import { errorMessage, jsonResponse } from "../_shared/http.ts";
import {
  computeDrivingRoute,
  geocodeAustralianAddress,
  MapsProviderError,
} from "../_shared/google-routes.ts";
import { callRpc } from "../_shared/supabase-rest.ts";

interface ResolutionInput {
  request_id: string;
  customer_id: string;
  pickup_address: string;
  destination_address: string;
  waypoints: Array<{
    address: string;
    id: string;
    stopOrder: number;
  }>;
}

function requiredEnvironment(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

async function upsertRoute(body: Record<string, unknown>) {
  const supabaseUrl = requiredEnvironment("SUPABASE_URL");
  const serviceRole = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(
    `${supabaseUrl}/rest/v1/delivery_route_geometry?on_conflict=request_id`,
    {
      method: "POST",
      headers: {
        apikey: serviceRole,
        Authorization: `Bearer ${serviceRole}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify(body),
    },
  );
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`Route storage failed (${response.status})`);
  }
  return Array.isArray(payload) ? payload[0] : payload;
}

async function updateWaypoint(
  waypointId: string,
  body: Record<string, unknown>,
) {
  const supabaseUrl = requiredEnvironment("SUPABASE_URL");
  const serviceRole = requiredEnvironment("SUPABASE_SERVICE_ROLE_KEY");
  const response = await fetch(
    `${supabaseUrl}/rest/v1/delivery_route_waypoints?id=eq.${encodeURIComponent(waypointId)}`,
    {
      method: "PATCH",
      headers: {
        apikey: serviceRole,
        Authorization: `Bearer ${serviceRole}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) {
    throw new Error(`Waypoint storage failed (${response.status})`);
  }
}

function emptyGeometry() {
  return {
    destination_formatted_address: null,
    destination_latitude: null,
    destination_longitude: null,
    destination_place_id: null,
    distance_meters: null,
    duration_seconds: null,
    encoded_polyline: null,
    pickup_formatted_address: null,
    pickup_latitude: null,
    pickup_longitude: null,
    pickup_place_id: null,
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Authentication required" }, 401);
  }

  try {
    const body = await request.json() as { requestId?: string };
    if (!body.requestId) {
      return jsonResponse({ error: "requestId is required" }, 400);
    }

    const rows = await callRpc<ResolutionInput[]>(
      "prepare_delivery_route_resolution",
      { p_request_id: body.requestId },
      { accessToken: authorization },
    );
    const input = rows[0];
    if (!input) return jsonResponse({ error: "Request not found" }, 404);

    const googleApiKey = Deno.env.get("GOOGLE_MAPS_SERVER_API_KEY");
    if (!googleApiKey) {
      await Promise.all(
        input.waypoints.map((waypoint) =>
          updateWaypoint(waypoint.id, {
            formatted_address: null,
            latitude: null,
            longitude: null,
            place_id: null,
            resolution_status: "failed",
          })
        ),
      );
      const route = await upsertRoute({
        ...emptyGeometry(),
        customer_id: input.customer_id,
        provider: "development",
        provider_error_code: "GOOGLE_MAPS_NOT_CONFIGURED",
        request_id: input.request_id,
        resolution_status: "unconfigured",
        resolved_at: null,
      });
      return jsonResponse({ route });
    }

    await Promise.all(
      input.waypoints.map((waypoint) =>
        updateWaypoint(waypoint.id, {
          formatted_address: null,
          latitude: null,
          longitude: null,
          place_id: null,
          resolution_status: "pending",
        })
      ),
    );

    await upsertRoute({
      ...emptyGeometry(),
      customer_id: input.customer_id,
      provider: "google",
      provider_error_code: null,
      request_id: input.request_id,
      resolution_status: "pending",
      resolved_at: null,
    });

    try {
      const [pickup, destination, ...resolvedWaypoints] = await Promise.all([
        geocodeAustralianAddress(googleApiKey, input.pickup_address),
        geocodeAustralianAddress(googleApiKey, input.destination_address),
        ...input.waypoints.map((waypoint) =>
          geocodeAustralianAddress(googleApiKey, waypoint.address)
        ),
      ]);
      const computed = await computeDrivingRoute(
        googleApiKey,
        pickup,
        destination,
        resolvedWaypoints,
      );
      await Promise.all(
        input.waypoints.map((waypoint, index) => {
          const resolved = resolvedWaypoints[index];
          return updateWaypoint(waypoint.id, {
            formatted_address: resolved.formattedAddress,
            latitude: resolved.latitude,
            longitude: resolved.longitude,
            place_id: resolved.placeId,
            resolution_status: "ready",
          });
        }),
      );
      const route = await upsertRoute({
        customer_id: input.customer_id,
        destination_formatted_address: destination.formattedAddress,
        destination_latitude: destination.latitude,
        destination_longitude: destination.longitude,
        destination_place_id: destination.placeId,
        distance_meters: computed.distanceMeters,
        duration_seconds: computed.durationSeconds,
        encoded_polyline: computed.encodedPolyline,
        pickup_formatted_address: pickup.formattedAddress,
        pickup_latitude: pickup.latitude,
        pickup_longitude: pickup.longitude,
        pickup_place_id: pickup.placeId,
        provider: "google",
        provider_error_code: null,
        request_id: input.request_id,
        resolution_status: "ready",
        resolved_at: new Date().toISOString(),
      });
      return jsonResponse({ route });
    } catch (error) {
      const code = error instanceof MapsProviderError
        ? error.code
        : "MAPS_PROVIDER_ERROR";
      await upsertRoute({
        ...emptyGeometry(),
        customer_id: input.customer_id,
        provider: "google",
        provider_error_code: code,
        request_id: input.request_id,
        resolution_status: "failed",
        resolved_at: null,
      });
      await Promise.all(
        input.waypoints.map((waypoint) =>
          updateWaypoint(waypoint.id, {
            formatted_address: null,
            latitude: null,
            longitude: null,
            place_id: null,
            resolution_status: "failed",
          })
        ),
      );
      return jsonResponse(
        { error: errorMessage(error), providerCode: code },
        422,
      );
    }
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
