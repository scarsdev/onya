import type { VehicleType } from "./marketplace";
import type {
  DeliveryRouteGeometry,
  DeliveryRouteWaypoint,
} from "./requests";
import { requireSupabase } from "./supabase";

export type DeliveryState =
  | "draft"
  | "open"
  | "offer_selected"
  | "payment_required"
  | "accepted"
  | "ready_for_pickup"
  | "collected"
  | "in_transit"
  | "arriving"
  | "delivered_pending_confirmation"
  | "completed"
  | "cancelled"
  | "disputed";

export type DeliveryAction =
  | "mark_ready"
  | "verify_pickup"
  | "start_transit"
  | "mark_arriving"
  | "verify_delivery"
  | "confirm_delivery"
  | "raise_dispute";

export interface DeliverySummary {
  request_id: string;
  delivery_state: DeliveryState;
  my_role: "customer" | "carrier";
  counterpart_name: string;
  item_name: string | null;
  pickup_town: string;
  destination_town: string;
  assigned_amount_cents: number;
  updated_at: string;
  planned_trip_id: string | null;
  collection_reference: string | null;
  pickup_business_name: string | null;
  pickup_address_line: string | null;
  earliest_pickup_at: string | null;
  delivery_deadline_at: string | null;
  estimated_pickup_at: string | null;
  estimated_delivery_at: string | null;
  approximate_weight_kg: number | null;
  temperature_controlled: boolean | null;
  minimum_temperature_c: number | null;
  maximum_temperature_c: number | null;
  payment_state:
    | "authorised"
    | "released"
    | "partially_refunded"
    | "refunded"
    | null;
  platform_fee_cents: number | null;
  carrier_earning_cents: number | null;
  eta_minutes: number | null;
}

export interface DeliveryWorkspace extends DeliverySummary {
  item_description: string | null;
  pickup_address_line: string;
  destination_address_line: string;
  pickup_contact_name: string;
  destination_contact_name: string;
  customer_name: string;
  carrier_name: string;
  vehicle_type: VehicleType | null;
  refrigerated: boolean | null;
  payment_state:
    | "authorised"
    | "released"
    | "partially_refunded"
    | "refunded";
  platform_fee_cents: number;
  carrier_earning_cents: number;
  pickup_verified_at: string | null;
  delivery_verified_at: string | null;
  latitude: number | null;
  longitude: number | null;
  eta_minutes: number | null;
  location_updated_at: string | null;
  created_at: string;
}

export interface DeliveryPreferences {
  request_id: string;
  handoff_method: "hand_to_me" | "leave_safely";
  dropoff_location:
    | "doorstep"
    | "reception"
    | "loading_dock"
    | "farm_gate"
    | "security"
    | "other"
    | null;
  delivery_instructions: string;
  contact_preference: "message" | "call" | "either";
  delivery_photo_required: boolean;
}

export interface DeliveryLocation {
  request_id: string;
  carrier_id: string;
  latitude: number;
  longitude: number;
  eta_minutes: number | null;
  accuracy_m: number | null;
  heading_degrees: number | null;
  speed_mps: number | null;
  captured_at: string;
  updated_at: string;
}

export interface DeliveryWaypointProgress {
  waypoint_id: string;
  request_id: string;
  status: "pending" | "arrived" | "completed";
  arrived_at: string | null;
  completed_at: string | null;
  arrival_latitude: number | null;
  arrival_longitude: number | null;
  arrival_accuracy_m: number | null;
  proof_evidence_id: string | null;
  completion_note: string | null;
  planned_arrival_at: string | null;
  predicted_arrival_at: string | null;
  eta_minutes: number | null;
  distance_meters: number | null;
  proximity_status: "unknown" | "en_route" | "nearby" | "at_stop";
  late_minutes: number;
  intelligence_updated_at: string | null;
}

export interface DeliveryException {
  id: string;
  request_id: string;
  waypoint_id: string | null;
  exception_type: "late_stop" | "stale_location" | "carrier_unavailable";
  status: "open" | "acknowledged" | "resolved";
  severity: "warning" | "critical";
  summary: string;
  detail: string;
  detected_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  updated_at: string;
}

export interface DeliveryMessage {
  id: string;
  request_id: string;
  sender_id: string | null;
  message_type: "user" | "system";
  body: string;
  created_at: string;
}

export interface NearbyCarrierTrip {
  trip_id: string;
  carrier_id: string;
  carrier_name: string;
  carrier_rating: number | null;
  carrier_review_count: number;
  carrier_completed_deliveries: number;
  carrier_is_verified: boolean;
  carrier_is_power_carrier: boolean;
  carrier_earned_badges: string[];
  carrier_focus_tags: string[];
  origin_town: string;
  origin_postcode: string;
  destination_town: string;
  destination_postcode: string;
  departure_window_start: string;
  expected_arrival_at: string;
  vehicle_type: VehicleType;
  refrigerated: boolean;
  available_weight_kg: number;
  suggested_bounty_cents: number;
}

export async function completeDevelopmentPayment(requestId: string) {
  const { data, error } = await requireSupabase().rpc(
    "complete_development_payment",
    { p_request_id: requestId },
  );
  if (error) throw error;
  return data;
}

export async function listMyDeliveries(): Promise<DeliverySummary[]> {
  const { data, error } = await requireSupabase().rpc("list_my_deliveries");
  if (error) throw error;
  return (data ?? []) as DeliverySummary[];
}

export async function getDeliveryWorkspace(
  requestId: string,
): Promise<DeliveryWorkspace> {
  const { data, error } = await requireSupabase().rpc(
    "get_delivery_workspace",
    { p_request_id: requestId },
  );
  if (error) throw error;
  const workspace = (data ?? [])[0] as DeliveryWorkspace | undefined;
  if (!workspace) throw new Error("Delivery workspace was not found");
  return workspace;
}

export async function getDeliveryPreferences(
  requestId: string,
): Promise<DeliveryPreferences | null> {
  const { data, error } = await requireSupabase().rpc(
    "get_request_delivery_preferences",
    { p_request_id: requestId },
  );
  if (error) throw error;
  return ((data ?? [])[0] as DeliveryPreferences | undefined) ?? null;
}

export async function advanceDelivery(
  requestId: string,
  action: DeliveryAction,
  pin?: string,
) {
  const { data, error } = await requireSupabase().rpc("advance_delivery", {
    p_request_id: requestId,
    p_action: action,
    p_pin: pin ?? null,
  });
  if (error) throw error;
  return data;
}

export async function getDeliveryHandoffCode(
  requestId: string,
  stage: "pickup" | "delivery",
) {
  const { data, error } = await requireSupabase().rpc(
    "get_delivery_handoff_code",
    {
      p_request_id: requestId,
      p_stage: stage,
    },
  );
  if (error) throw error;
  return typeof data === "string" ? data : null;
}

export async function listDeliveryMessages(
  requestId: string,
): Promise<DeliveryMessage[]> {
  const { data, error } = await requireSupabase()
    .from("delivery_messages")
    .select("id,request_id,sender_id,message_type,body,created_at")
    .eq("request_id", requestId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data as DeliveryMessage[];
}

export async function sendDeliveryMessage(requestId: string, body: string) {
  const { data, error } = await requireSupabase().rpc(
    "send_delivery_message",
    { p_request_id: requestId, p_body: body.trim() },
  );
  if (error) throw error;
  return data as string;
}

export async function markDeliveryConversationRead(requestId: string) {
  const { error } = await requireSupabase().rpc(
    "mark_delivery_conversation_read",
    { p_request_id: requestId },
  );
  if (error) throw error;
}

let deliveryMessageSubscriptionSequence = 0;

export function subscribeToDeliveryMessages(
  requestId: string,
  onMessage: (message: DeliveryMessage) => void,
) {
  const client = requireSupabase();
  deliveryMessageSubscriptionSequence += 1;
  const channel = client
    .channel(
      `delivery-messages:${requestId}:${deliveryMessageSubscriptionSequence}`,
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        filter: `request_id=eq.${requestId}`,
        schema: "public",
        table: "delivery_messages",
      },
      (payload) => onMessage(payload.new as DeliveryMessage),
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function getCurrentDeliveryLocation(
  requestId: string,
): Promise<DeliveryLocation | null> {
  const { data, error } = await requireSupabase()
    .from("current_delivery_locations")
    .select(
      "request_id,carrier_id,latitude,longitude,eta_minutes,accuracy_m,heading_degrees,speed_mps,captured_at,updated_at",
    )
    .eq("request_id", requestId)
    .maybeSingle();
  if (error) throw error;
  return data as DeliveryLocation | null;
}

export async function getDeliveryRouteGeometry(
  requestId: string,
): Promise<DeliveryRouteGeometry | null> {
  const { data, error } = await requireSupabase()
    .from("delivery_route_geometry")
    .select(
      "request_id,resolution_status,provider,pickup_latitude,pickup_longitude,destination_latitude,destination_longitude,encoded_polyline,distance_meters,duration_seconds,resolved_at",
    )
    .eq("request_id", requestId)
    .maybeSingle();
  if (error) throw error;
  return data as DeliveryRouteGeometry | null;
}

export async function listDeliveryRouteWaypoints(
  requestId: string,
): Promise<DeliveryRouteWaypoint[]> {
  const { data, error } = await requireSupabase()
    .from("delivery_route_waypoints")
    .select(
      "id,request_id,stop_order,address_line,town,postcode,contact_name,contact_phone,instructions,resolution_status,latitude,longitude,formatted_address,place_id",
    )
    .eq("request_id", requestId)
    .order("stop_order", { ascending: true });
  if (error) throw error;
  return (data ?? []) as DeliveryRouteWaypoint[];
}

export async function listDeliveryWaypointProgress(
  requestId: string,
): Promise<DeliveryWaypointProgress[]> {
  const { data, error } = await requireSupabase()
    .from("delivery_waypoint_progress")
    .select(
      "waypoint_id,request_id,status,arrived_at,completed_at,arrival_latitude,arrival_longitude,arrival_accuracy_m,proof_evidence_id,completion_note,planned_arrival_at,predicted_arrival_at,eta_minutes,distance_meters,proximity_status,late_minutes,intelligence_updated_at",
    )
    .eq("request_id", requestId);
  if (error) throw error;
  return (data ?? []) as DeliveryWaypointProgress[];
}

export async function listDeliveryExceptions(
  requestId: string,
): Promise<DeliveryException[]> {
  const { data, error } = await requireSupabase()
    .from("delivery_exceptions")
    .select(
      "id,request_id,waypoint_id,exception_type,status,severity,summary,detail,detected_at,acknowledged_at,resolved_at,updated_at",
    )
    .eq("request_id", requestId)
    .order("detected_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as DeliveryException[];
}

let deliveryExceptionSubscriptionSequence = 0;

export function subscribeToDeliveryExceptions(
  requestId: string,
  onException: (exception: DeliveryException) => void,
) {
  const client = requireSupabase();
  deliveryExceptionSubscriptionSequence += 1;
  const channel = client
    .channel(
      `delivery-exceptions:${requestId}:${deliveryExceptionSubscriptionSequence}`,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        filter: `request_id=eq.${requestId}`,
        schema: "public",
        table: "delivery_exceptions",
      },
      (payload) => onException(payload.new as DeliveryException),
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

let deliveryWaypointSubscriptionSequence = 0;

export function subscribeToDeliveryWaypointProgress(
  requestId: string,
  onProgress: (progress: DeliveryWaypointProgress) => void,
) {
  const client = requireSupabase();
  deliveryWaypointSubscriptionSequence += 1;
  const channel = client
    .channel(
      `delivery-waypoints:${requestId}:${deliveryWaypointSubscriptionSequence}`,
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        filter: `request_id=eq.${requestId}`,
        schema: "public",
        table: "delivery_waypoint_progress",
      },
      (payload) => onProgress(payload.new as DeliveryWaypointProgress),
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function advanceDeliveryWaypoint(input: {
  accuracyM?: number | null;
  action: "mark_arrived" | "complete";
  evidenceId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  note?: string;
  requestId: string;
  waypointId: string;
}) {
  const { data, error } = await requireSupabase().rpc(
    "advance_delivery_waypoint",
    {
      p_accuracy_m: input.accuracyM ?? null,
      p_action: input.action,
      p_evidence_id: input.evidenceId ?? null,
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_note: input.note?.trim() || null,
      p_request_id: input.requestId,
      p_waypoint_id: input.waypointId,
    },
  );
  if (error) throw error;
  return data as DeliveryWaypointProgress;
}

let deliveryLocationSubscriptionSequence = 0;

export function subscribeToDeliveryLocation(
  requestId: string,
  onChange: (location: DeliveryLocation | null) => void,
) {
  const client = requireSupabase();
  deliveryLocationSubscriptionSequence += 1;
  const channel = client
    .channel(
      `delivery-location:${requestId}:${deliveryLocationSubscriptionSequence}`,
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        filter: `request_id=eq.${requestId}`,
        schema: "public",
        table: "current_delivery_locations",
      },
      (payload) => {
        onChange(
          payload.eventType === "DELETE"
            ? null
            : (payload.new as DeliveryLocation),
        );
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function listNearbyCarrierTrips(): Promise<NearbyCarrierTrip[]> {
  const { data, error } = await requireSupabase().rpc(
    "list_nearby_carrier_trips",
  );
  if (error) throw error;
  return (data ?? []) as NearbyCarrierTrip[];
}
