import type { ItemCategory } from "./requests";
import { requireSupabase } from "./supabase";

export type VehicleType =
  | "car"
  | "ute"
  | "small_van"
  | "large_van"
  | "refrigerated_van"
  | "truck";

export type RouteFlexibility = "direct" | "nearby" | "any_on_way";

export interface CreateTripInput {
  originTown: string;
  originPostcode: string;
  destinationTown: string;
  destinationPostcode: string;
  departureWindowStart: Date;
  departureWindowEnd: Date;
  expectedArrivalAt: Date;
  vehicleType: VehicleType;
  availableWeightKg: number;
  refrigerated: boolean;
  maximumDetourKm: number;
  acceptedCategories: ItemCategory[];
  acceptsJobsAlongRoute: boolean;
  routeFlexibility: RouteFlexibility;
  corridorTowns: string[];
}

export interface SubmitOfferInput {
  requestId: string;
  tripId: string;
  amountCents: number;
  message: string;
  estimatedPickupAt: Date;
  estimatedDeliveryAt: Date;
}

export interface MatchingRequest {
  request_id: string;
  customer_id: string;
  customer_name: string;
  customer_rating: number | null;
  customer_review_count: number;
  customer_latest_review: string | null;
  customer_is_business: boolean;
  business_name: string | null;
  business_logo_url: string | null;
  business_is_power_user: boolean;
  item_name: string;
  item_category: ItemCategory;
  pickup_town: string;
  pickup_postcode: string;
  destination_town: string;
  destination_postcode: string;
  earliest_pickup_at: string;
  delivery_deadline_at: string;
  proposed_bounty_cents: number;
  approximate_weight_kg: number;
  temperature_controlled: boolean;
  minimum_temperature_c: number | null;
  maximum_temperature_c: number | null;
  required_vehicle_type: VehicleType | null;
}

export interface RequestOffer {
  offer_id: string;
  carrier_id: string;
  carrier_name: string;
  carrier_rating: number | null;
  carrier_review_count: number;
  carrier_latest_review: string | null;
  carrier_completed_deliveries: number;
  carrier_completion_rate: number;
  carrier_is_verified: boolean;
  carrier_is_power_carrier: boolean;
  carrier_earned_badges: string[];
  amount_cents: number;
  message: string | null;
  estimated_pickup_at: string | null;
  estimated_delivery_at: string | null;
  offer_state: "pending" | "accepted" | "withdrawn" | "declined" | "expired";
  trip_origin_town: string | null;
  trip_destination_town: string | null;
  vehicle_type: VehicleType | null;
  refrigerated: boolean | null;
}

export interface PendingCarrierOffer {
  offer_id: string;
  request_id: string;
  item_name: string;
  pickup_town: string;
  destination_town: string;
  amount_cents: number;
  estimated_pickup_at: string;
  estimated_delivery_at: string;
  created_at: string;
}

export interface OwnRequestOffer {
  id: string;
  amount_cents: number;
  message: string | null;
  estimated_pickup_at: string | null;
  estimated_delivery_at: string | null;
  state: "pending" | "accepted" | "withdrawn" | "declined" | "expired";
}

export async function getOwnRoles() {
  const { data, error } = await requireSupabase()
    .from("user_roles")
    .select("role");
  if (error) throw error;
  return data.map(({ role }) => role as "customer" | "carrier" | "administrator");
}

export async function listOwnedTrips() {
  const client = requireSupabase();

  if (__DEV__) {
    const { error: refreshError } = await client.rpc(
      "refresh_seeded_demo_marketplace",
    );
    if (refreshError) throw refreshError;
  }

  const { data, error } = await client
    .from("planned_trips")
    .select(
      "id,origin_town,origin_postcode,destination_town,destination_postcode,departure_window_start,departure_window_end,expected_arrival_at,vehicle_type,available_weight_kg,refrigerated,accepts_jobs_along_route,route_flexibility,corridor_towns",
    )
    .gte("departure_window_end", new Date().toISOString())
    .order("departure_window_start", { ascending: true })
    .limit(5);
  if (error) throw error;
  return data;
}

export async function getOwnedTrip(tripId: string) {
  const { data, error } = await requireSupabase()
    .from("planned_trips")
    .select(
      "id,origin_town,origin_postcode,destination_town,destination_postcode,departure_window_start,departure_window_end,expected_arrival_at,vehicle_type,available_weight_kg,refrigerated,accepts_jobs_along_route,route_flexibility,corridor_towns",
    )
    .eq("id", tripId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createTrip(input: CreateTripInput): Promise<string> {
  const { data, error } = await requireSupabase().rpc("create_planned_trip", {
    p_origin_town: input.originTown.trim(),
    p_origin_postcode: input.originPostcode.trim(),
    p_destination_town: input.destinationTown.trim(),
    p_destination_postcode: input.destinationPostcode.trim(),
    p_departure_window_start: input.departureWindowStart.toISOString(),
    p_departure_window_end: input.departureWindowEnd.toISOString(),
    p_expected_arrival_at: input.expectedArrivalAt.toISOString(),
    p_vehicle_type: input.vehicleType,
    p_available_weight_kg: input.availableWeightKg,
    p_refrigerated: input.refrigerated,
    p_maximum_detour_km: input.maximumDetourKm,
    p_accepted_categories: input.acceptedCategories,
    p_accepts_jobs_along_route: input.acceptsJobsAlongRoute,
    p_route_flexibility: input.routeFlexibility,
    p_corridor_towns: input.corridorTowns,
  });
  if (error) throw error;
  if (typeof data !== "string") throw new Error("Trip was not returned");
  return data;
}

export async function listMatchingRequests(
  tripId: string,
): Promise<MatchingRequest[]> {
  const { data, error } = await requireSupabase().rpc(
    "list_matching_requests_with_reputation",
    { p_trip_id: tripId },
  );
  if (error) throw error;
  return (data ?? []) as MatchingRequest[];
}

export async function getMatchingRequest(
  tripId: string,
  requestId: string,
): Promise<MatchingRequest | null> {
  const { data, error } = await requireSupabase().rpc(
    "get_matching_request_with_reputation",
    { p_request_id: requestId, p_trip_id: tripId },
  );
  if (error) throw error;
  return ((data ?? [])[0] as MatchingRequest | undefined) ?? null;
}

export async function submitOffer(input: SubmitOfferInput): Promise<string> {
  const { data, error } = await requireSupabase().rpc("submit_offer", {
    p_request_id: input.requestId,
    p_trip_id: input.tripId,
    p_amount_cents: input.amountCents,
    p_message: input.message.trim(),
    p_estimated_pickup_at: input.estimatedPickupAt.toISOString(),
    p_estimated_delivery_at: input.estimatedDeliveryAt.toISOString(),
  });
  if (error) throw error;
  if (typeof data !== "string") throw new Error("Offer was not returned");
  return data;
}

export async function listRequestOffers(
  requestId: string,
): Promise<RequestOffer[]> {
  const { data, error } = await requireSupabase().rpc(
    "list_owned_request_offers_with_reputation",
    { p_request_id: requestId },
  );
  if (error) throw error;
  return (data ?? []) as RequestOffer[];
}

export async function selectRequestOffer(requestId: string, offerId: string) {
  const { data, error } = await requireSupabase().rpc(
    "select_owned_request_offer",
    { p_request_id: requestId, p_offer_id: offerId },
  );
  if (error) throw error;
  return data;
}

export async function listMyPendingOffers(): Promise<PendingCarrierOffer[]> {
  const { data, error } = await requireSupabase().rpc("list_my_pending_offers");
  if (error) throw error;
  return (data ?? []) as PendingCarrierOffer[];
}

export async function getOwnOfferForRequest(
  requestId: string,
): Promise<OwnRequestOffer | null> {
  const { data, error } = await requireSupabase()
    .from("offers")
    .select(
      "id,amount_cents,message,estimated_pickup_at,estimated_delivery_at,state",
    )
    .eq("request_id", requestId)
    .maybeSingle();
  if (error) throw error;
  return data as OwnRequestOffer | null;
}

export async function withdrawOwnOffer(offerId: string) {
  const { data, error } = await requireSupabase().rpc("withdraw_own_offer", {
    p_offer_id: offerId,
  });
  if (error) throw error;
  return data;
}
