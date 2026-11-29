import type { ImagePickerAsset } from "expo-image-picker";

import { requireSupabase } from "./supabase";

export type ItemCategory =
  | "general"
  | "groceries"
  | "meat"
  | "seafood"
  | "alcohol_business"
  | "other";

export interface ItemDraftInput {
  requestId: string | null;
  name: string;
  description: string;
  category: ItemCategory;
  quantity: number;
  quantityUnit: string;
  weightKg: number;
  declaredValueCents: number;
  fragile: boolean;
  temperatureControlled: boolean;
  minimumTemperatureC: number | null;
  maximumTemperatureC: number | null;
}

export interface PublishRequestInput {
  requestId: string;
  pickupTown: string;
  pickupPostcode: string;
  pickupAddressLine: string;
  pickupContactName: string;
  pickupContactPhone: string;
  destinationTown: string;
  destinationPostcode: string;
  destinationAddressLine: string;
  destinationContactName: string;
  destinationContactPhone: string;
  bountyCents: number;
  pickupAt?: string;
  declarationAccepted: boolean;
}

export interface DeliveryWaypointInput {
  addressLine: string;
  town: string;
  postcode: string;
  contactName: string;
  contactPhone: string;
  instructions: string;
}

export interface DeliveryRouteWaypoint {
  id: string;
  request_id: string;
  stop_order: number;
  address_line: string;
  town: string;
  postcode: string;
  contact_name: string;
  contact_phone: string;
  instructions: string;
  resolution_status: "pending" | "ready" | "failed";
  latitude: number | null;
  longitude: number | null;
  formatted_address: string | null;
  place_id: string | null;
}

export type HandoffMethod = "hand_to_me" | "leave_safely";
export type DropoffLocation =
  | "doorstep"
  | "reception"
  | "loading_dock"
  | "farm_gate"
  | "security"
  | "other";
export type ContactPreference = "message" | "call" | "either";

export interface DeliveryPreferencesInput {
  requestId: string;
  handoffMethod: HandoffMethod;
  dropoffLocation: DropoffLocation | null;
  deliveryInstructions: string;
  contactPreference: ContactPreference;
  photoRequired: boolean;
}

export interface DeliveryRouteGeometry {
  request_id: string;
  resolution_status: "pending" | "ready" | "failed" | "unconfigured";
  provider: "google" | "development";
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  destination_latitude: number | null;
  destination_longitude: number | null;
  encoded_polyline: string | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  resolved_at: string | null;
}

export async function saveItemDraft(input: ItemDraftInput): Promise<string> {
  const { data, error } = await requireSupabase().rpc("save_request_item_draft", {
    p_request_id: input.requestId,
    p_name: input.name.trim(),
    p_description: input.description.trim(),
    p_category: input.category,
    p_quantity: input.quantity,
    p_quantity_unit: input.quantityUnit.trim(),
    p_weight_kg: input.weightKg,
    p_declared_value_cents: input.declaredValueCents,
    p_fragile: input.fragile,
    p_temperature_controlled: input.temperatureControlled,
    p_minimum_temperature_c: input.minimumTemperatureC,
    p_maximum_temperature_c: input.maximumTemperatureC,
  });

  if (error) throw error;
  if (typeof data !== "string") throw new Error("Draft request was not returned");
  return data;
}

export async function publishRequest(input: PublishRequestInput) {
  const earliestPickup = input.pickupAt
    ? new Date(input.pickupAt)
    : new Date(Date.now() + 60 * 60 * 1000);
  const deadline = new Date(
    earliestPickup.getTime() + (input.pickupAt ? 8 : 24) * 60 * 60 * 1000,
  );
  const { data, error } = await requireSupabase().rpc("publish_owned_request", {
    p_request_id: input.requestId,
    p_pickup_town: input.pickupTown.trim(),
    p_pickup_postcode: input.pickupPostcode.trim(),
    p_pickup_address_line: input.pickupAddressLine.trim(),
    p_pickup_contact_name: input.pickupContactName.trim(),
    p_pickup_contact_phone: input.pickupContactPhone.trim(),
    p_destination_town: input.destinationTown.trim(),
    p_destination_postcode: input.destinationPostcode.trim(),
    p_destination_address_line: input.destinationAddressLine.trim(),
    p_destination_contact_name: input.destinationContactName.trim(),
    p_destination_contact_phone: input.destinationContactPhone.trim(),
    p_earliest_pickup_at: earliestPickup.toISOString(),
    p_delivery_deadline_at: deadline.toISOString(),
    p_bounty_cents: input.bountyCents,
    p_required_vehicle_type: "small_van",
    p_declaration_accepted: input.declarationAccepted,
  });

  if (error) throw error;
  return data;
}

export async function resolveDeliveryRoute(requestId: string) {
  const { data, error } = await requireSupabase().functions.invoke<{
    route: DeliveryRouteGeometry;
  }>("resolve-delivery-route", {
    body: { requestId },
  });
  if (error) {
    const context = error.context as Response | undefined;
    const payload = await context?.json().catch(() => null);
    throw new Error(
      payload && typeof payload.error === "string"
        ? payload.error
        : error.message,
    );
  }
  if (!data?.route) throw new Error("Route resolution was not returned");
  return data.route;
}

export async function saveDeliveryWaypoints(
  requestId: string,
  waypoints: DeliveryWaypointInput[],
) {
  const { data, error } = await requireSupabase().rpc(
    "replace_owned_delivery_waypoints",
    {
      p_request_id: requestId,
      p_waypoints: waypoints.map((waypoint) => ({
        addressLine: waypoint.addressLine.trim(),
        contactName: waypoint.contactName.trim(),
        contactPhone: waypoint.contactPhone.trim(),
        instructions: waypoint.instructions.trim(),
        postcode: waypoint.postcode.trim(),
        town: waypoint.town.trim(),
      })),
    },
  );
  if (error) throw error;
  return data;
}

export async function saveDeliveryPreferences(
  input: DeliveryPreferencesInput,
) {
  const { data, error } = await requireSupabase().rpc(
    "save_request_delivery_preferences",
    {
      p_request_id: input.requestId,
      p_handoff_method: input.handoffMethod,
      p_dropoff_location: input.dropoffLocation,
      p_delivery_instructions: input.deliveryInstructions.trim(),
      p_contact_preference: input.contactPreference,
      p_photo_required: input.photoRequired,
    },
  );
  if (error) throw error;
  return data;
}

export async function getOwnedRequest(requestId: string) {
  const { data, error } = await requireSupabase()
    .from("delivery_requests")
    .select(
      "id,state,pickup_town,destination_town,proposed_bounty_cents,created_at,delivery_items(name,category,quantity,quantity_unit),delivery_route_geometry(request_id,resolution_status,provider,pickup_latitude,pickup_longitude,destination_latitude,destination_longitude,encoded_polyline,distance_meters,duration_seconds,resolved_at)",
    )
    .eq("id", requestId)
    .single();

  if (error) throw error;
  return data;
}

export async function listOwnedRequests() {
  const client = requireSupabase();
  const columns = "id,state,pickup_town,destination_town,proposed_bounty_cents,created_at";
  const [active, recent] = await Promise.all([
    client.from("delivery_requests").select(columns)
      .not("state", "in", "(draft,completed,cancelled,disputed)")
      .order("created_at", { ascending: false }).limit(50),
    client.from("delivery_requests").select(columns)
      .order("created_at", { ascending: false }).limit(5),
  ]);
  if (active.error) throw active.error;
  if (recent.error) throw recent.error;
  return [...new Map([...active.data, ...recent.data].map((row) => [row.id, row])).values()];
}

export interface OwnedRequestCounts {
  active: number;
  total: number;
}

export async function getOwnedRequestCounts(): Promise<OwnedRequestCounts> {
  const client = requireSupabase();
  const inactiveStates = ["draft", "completed", "cancelled", "disputed"];
  const [totalResult, inactiveResult] = await Promise.all([
    client
      .from("delivery_requests")
      .select("id", { count: "exact", head: true }),
    client
      .from("delivery_requests")
      .select("id", { count: "exact", head: true })
      .in("state", inactiveStates),
  ]);

  if (totalResult.error) throw totalResult.error;
  if (inactiveResult.error) throw inactiveResult.error;

  const total = totalResult.count ?? 0;
  const inactive = inactiveResult.count ?? 0;
  return { active: Math.max(0, total - inactive), total };
}

export async function uploadRequestPhotos(
  requestId: string,
  assets: ImagePickerAsset[],
) {
  if (assets.length === 0) return [];
  const supabase = requireSupabase();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("Authentication required");

  const uploadedPaths: string[] = [];
  try {
    for (const [index, asset] of assets.entries()) {
      const extension = imageExtension(asset);
      const path = `${user.id}/${requestId}/${Date.now()}-${index}.${extension}`;
      const body = asset.file
        ? asset.file
        : asset.base64
          ? decodeBase64(asset.base64)
          : await fetch(asset.uri).then((response) => response.arrayBuffer());
      const { error } = await supabase.storage
        .from("request-evidence")
        .upload(path, body, {
          contentType: asset.mimeType ?? `image/${extension}`,
          upsert: false,
        });
      if (error) throw error;
      uploadedPaths.push(path);
    }

    const { error } = await supabase.rpc("attach_request_photos", {
      p_request_id: requestId,
      p_paths: uploadedPaths,
    });
    if (error) throw error;
    return uploadedPaths;
  } catch (caught) {
    if (uploadedPaths.length > 0) {
      await supabase.storage.from("request-evidence").remove(uploadedPaths);
    }
    throw caught;
  }
}

function imageExtension(asset: ImagePickerAsset) {
  const fromName = asset.fileName?.split(".").pop()?.toLowerCase();
  if (fromName && ["jpg", "jpeg", "png", "webp"].includes(fromName)) {
    return fromName === "jpeg" ? "jpg" : fromName;
  }
  if (asset.mimeType === "image/png") return "png";
  if (asset.mimeType === "image/webp") return "webp";
  return "jpg";
}

function decodeBase64(value: string) {
  const binary = globalThis.atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes.buffer;
}
