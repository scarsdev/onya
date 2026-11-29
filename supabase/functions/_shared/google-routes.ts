export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface GeocodedPoint extends RoutePoint {
  formattedAddress: string;
  placeId: string;
}

export interface ComputedRoute {
  distanceMeters: number;
  durationSeconds: number;
  encodedPolyline: string | null;
}

interface GoogleGeocodeResponse {
  status?: string;
  error_message?: string;
  results?: Array<{
    formatted_address?: string;
    place_id?: string;
    geometry?: {
      location?: { lat?: number; lng?: number };
    };
  }>;
}

interface GoogleRoutesResponse {
  routes?: Array<{
    distanceMeters?: number;
    duration?: string;
    polyline?: { encodedPolyline?: string };
  }>;
  error?: { message?: string; status?: string };
}

export class MapsProviderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
  ) {
    super(message);
    this.name = "MapsProviderError";
  }
}

export async function geocodeAustralianAddress(
  apiKey: string,
  address: string,
): Promise<GeocodedPoint> {
  const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
  url.searchParams.set("address", address);
  url.searchParams.set("components", "country:AU");
  url.searchParams.set("region", "au");
  url.searchParams.set("key", apiKey);

  const response = await fetch(url);
  const payload = await response.json().catch(() => null) as
    | GoogleGeocodeResponse
    | null;
  if (!response.ok) {
    throw new MapsProviderError(
      `Google geocoding request failed (${response.status})`,
      `GEOCODING_HTTP_${response.status}`,
    );
  }
  if (payload?.status !== "OK") {
    throw new MapsProviderError(
      payload?.error_message ?? "Google could not resolve this address",
      `GEOCODING_${payload?.status ?? "INVALID_RESPONSE"}`,
    );
  }

  const result = payload.results?.[0];
  const latitude = result?.geometry?.location?.lat;
  const longitude = result?.geometry?.location?.lng;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !result?.formatted_address ||
    !result.place_id
  ) {
    throw new MapsProviderError(
      "Google returned an incomplete geocoding result",
      "GEOCODING_INCOMPLETE",
    );
  }

  return {
    formattedAddress: result.formatted_address,
    latitude,
    longitude,
    placeId: result.place_id,
  };
}

export async function computeDrivingRoute(
  apiKey: string,
  origin: RoutePoint,
  destination: RoutePoint,
  intermediates: RoutePoint[] = [],
): Promise<ComputedRoute> {
  const response = await fetch(
    "https://routes.googleapis.com/directions/v2:computeRoutes",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify(
        buildDrivingRouteRequest(origin, destination, intermediates),
      ),
    },
  );
  const payload = await response.json().catch(() => null) as
    | GoogleRoutesResponse
    | null;
  if (!response.ok) {
    throw new MapsProviderError(
      payload?.error?.message ?? `Google route request failed (${response.status})`,
      payload?.error?.status ?? `ROUTES_HTTP_${response.status}`,
    );
  }

  const route = payload?.routes?.[0];
  if (
    typeof route?.distanceMeters !== "number" ||
    typeof route.duration !== "string"
  ) {
    throw new MapsProviderError(
      "Google did not return a driving route",
      "ROUTES_NOT_FOUND",
    );
  }

  return {
    distanceMeters: route.distanceMeters,
    durationSeconds: parseGoogleDuration(route.duration),
    encodedPolyline: route.polyline?.encodedPolyline ?? null,
  };
}

export function buildDrivingRouteRequest(
  origin: RoutePoint,
  destination: RoutePoint,
  intermediates: RoutePoint[] = [],
) {
  return {
    destination: routeWaypoint(destination),
    ...(intermediates.length > 0
      ? { intermediates: intermediates.map(routeWaypoint) }
      : {}),
    origin: routeWaypoint(origin),
    routingPreference: "TRAFFIC_AWARE",
    travelMode: "DRIVE",
  };
}

function routeWaypoint(point: RoutePoint) {
  return {
    location: {
      latLng: {
        latitude: point.latitude,
        longitude: point.longitude,
      },
    },
  };
}

export function parseGoogleDuration(value: string) {
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value);
  if (!match) {
    throw new MapsProviderError(
      "Google returned an invalid route duration",
      "ROUTES_INVALID_DURATION",
    );
  }
  return Math.round(Number(match[1]));
}
