"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useState } from "react";

import { createBrowserSupabaseClient } from "../../lib/supabase";

type DeliveryState =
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

type QueueFilter = "active" | "attention" | "disputed" | "completed";
type WorkflowFilter = "pickup" | "road" | "handoff" | "attention" | null;
type RealtimeStatus = "connecting" | "live" | "offline";
type AdminActionType =
  | "carrier_contacted"
  | "customer_contacted"
  | "note_added"
  | "dispute_escalated"
  | "exception_acknowledged"
  | "exception_resolved"
  | "carrier_reassigned";

type RequestRow = {
  id: string;
  state: DeliveryState;
  pickup_town: string;
  pickup_postcode: string;
  destination_town: string;
  destination_postcode: string;
  pickup_address: { address_line?: string } | null;
  destination_address: { address_line?: string } | null;
  pickup_contact: { name?: string; phone?: string } | null;
  destination_contact: { name?: string; phone?: string } | null;
  earliest_pickup_at: string | null;
  delivery_deadline_at: string | null;
  proposed_bounty_cents: number | null;
  required_vehicle_type: string | null;
  collection_reference: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type AssignmentRow = {
  request_id: string;
  offer_id: string;
  customer_id: string;
  carrier_id: string;
  assigned_at: string;
};

type ProfileRow = {
  id: string;
  full_name: string;
  home_town: string;
  postcode: string;
  phone: string | null;
};

type OfferRow = {
  id: string;
  request_id: string;
  carrier_id: string;
  planned_trip_id: string | null;
  amount_cents: number;
  estimated_pickup_at: string | null;
  estimated_delivery_at: string | null;
};

type ItemRow = {
  request_id: string;
  name: string;
  description: string | null;
  approximate_weight_kg: number | null;
  temperature_controlled: boolean;
  minimum_temperature_c: number | null;
  maximum_temperature_c: number | null;
};

type TripRow = {
  id: string;
  vehicle_type: string;
  available_weight_kg: number | null;
  refrigerated: boolean;
  insulated: boolean;
};

type PaymentRow = {
  request_id: string;
  state: "authorised" | "released" | "refunded";
  amount_cents: number;
  platform_fee_cents: number;
  carrier_earning_cents: number;
};

type LocationRow = {
  request_id: string;
  latitude: number;
  longitude: number;
  eta_minutes: number | null;
  accuracy_m: number | null;
  heading_degrees: number | null;
  speed_mps: number | null;
  captured_at: string;
  updated_at: string;
};

type RouteGeometryRow = {
  request_id: string;
  resolution_status: "pending" | "ready" | "failed" | "unconfigured";
  provider: "google" | "development";
  pickup_latitude: number | null;
  pickup_longitude: number | null;
  destination_latitude: number | null;
  destination_longitude: number | null;
  distance_meters: number | null;
  duration_seconds: number | null;
  resolved_at: string | null;
};

type RouteWaypointRow = {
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
};

type WaypointProgressRow = {
  waypoint_id: string;
  request_id: string;
  status: "pending" | "arrived" | "completed";
  arrived_at: string | null;
  completed_at: string | null;
  arrival_accuracy_m: number | null;
  proof_evidence_id: string | null;
  planned_arrival_at: string | null;
  predicted_arrival_at: string | null;
  eta_minutes: number | null;
  distance_meters: number | null;
  proximity_status: "unknown" | "en_route" | "nearby" | "at_stop";
  late_minutes: number;
  intelligence_updated_at: string | null;
};

type EvidenceRow = {
  id: string;
  request_id: string;
  uploader_id: string;
  stage: "pickup" | "waypoint" | "delivery";
  evidence_type: "photo" | "signature" | "temperature";
  storage_path: string | null;
  temperature_c: number | null;
  waypoint_id: string | null;
  note: string | null;
  captured_at: string;
};

type MessageRow = {
  id: string;
  request_id: string;
  sender_id: string | null;
  message_type: "user" | "system";
  body: string;
  created_at: string;
};

type EventRow = {
  id: string;
  request_id: string;
  actor_id: string | null;
  event_type: string;
  from_state: DeliveryState | null;
  to_state: DeliveryState | null;
  created_at: string;
};

type ReviewRow = {
  reviewee_id: string;
  overall_rating: number;
  publication_state: string;
};

type AdminActionRow = {
  id: string;
  request_id: string;
  administrator_id: string;
  action_type: AdminActionType;
  note: string;
  created_at: string;
};

type DeliveryExceptionRow = {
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
};

type ReassignmentCandidate = {
  offer_id: string;
  carrier_id: string;
  carrier_name: string;
  home_town: string;
  amount_cents: number;
  vehicle_type: string | null;
  refrigerated: boolean | null;
  estimated_pickup_at: string | null;
  estimated_delivery_at: string | null;
};

type Delivery = {
  request: RequestRow;
  assignment: AssignmentRow;
  offer: OfferRow;
  customer: ProfileRow;
  carrier: ProfileRow;
  item: ItemRow | null;
  trip: TripRow | null;
  payment: PaymentRow | null;
  location: LocationRow | null;
  routeGeometry: RouteGeometryRow | null;
  routeWaypoints: RouteWaypointRow[];
  waypointProgress: WaypointProgressRow[];
  evidence: EvidenceRow[];
  messages: MessageRow[];
  events: EventRow[];
  actions: AdminActionRow[];
  exceptions: DeliveryExceptionRow[];
  customerRating: number | null;
  carrierRating: number | null;
};

const activeStates = new Set<DeliveryState>([
  "accepted",
  "ready_for_pickup",
  "collected",
  "in_transit",
  "arriving",
  "delivered_pending_confirmation",
]);

const stageOrder: DeliveryState[] = [
  "accepted",
  "ready_for_pickup",
  "collected",
  "in_transit",
  "arriving",
  "delivered_pending_confirmation",
  "completed",
];

const regionalTownCoordinates: Record<string, { latitude: number; longitude: number }> = {
  ballina: { latitude: -28.8683, longitude: 153.5592 },
  "byron bay": { latitude: -28.6474, longitude: 153.602 },
  brisbane: { latitude: -27.4698, longitude: 153.0251 },
  "gold coast": { latitude: -28.0167, longitude: 153.4 },
  lismore: { latitude: -28.8135, longitude: 153.2773 },
  murwillumbah: { latitude: -28.3293, longitude: 153.3935 },
  nimbin: { latitude: -28.595, longitude: 153.224 },
  "tweed heads": { latitude: -28.1787, longitude: 153.537 },
  yamba: { latitude: -29.437, longitude: 153.361 },
};

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

function distanceKilometres(
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
) {
  const latitudeDelta = toRadians(to.latitude - from.latitude);
  const longitudeDelta = toRadians(to.longitude - from.longitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(toRadians(from.latitude)) *
      Math.cos(toRadians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatMoney(cents: number | null | undefined) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format((cents ?? 0) / 100);
}

function formatDateTime(value: string | null) {
  if (!value) return "Not recorded";
  return new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDelayMinutes(minutes: number) {
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours}h` : `${hours}h ${remainder}m`;
}

function shortId(value: string) {
  return `#${value.slice(-6).toUpperCase()}`;
}

function ratingFor(profileId: string, reviews: ReviewRow[]) {
  const ratings = reviews
    .filter(
      (review) =>
        review.reviewee_id === profileId && review.publication_state === "published",
    )
    .map((review) => review.overall_rating);
  if (ratings.length === 0) return null;
  return ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length;
}

function isLate(delivery: Delivery) {
  const deadline = delivery.request.delivery_deadline_at;
  return (
    !!deadline &&
    activeStates.has(delivery.request.state) &&
    new Date(deadline).getTime() < Date.now()
  );
}

function hasStaleLocation(delivery: Delivery, nowMs = Date.now()) {
  if (!activeStates.has(delivery.request.state)) return false;
  if (!delivery.location) return true;
  return nowMs - new Date(delivery.location.updated_at).getTime() > 20 * 60 * 1000;
}

function attentionReason(delivery: Delivery) {
  if (delivery.request.state === "disputed") return "Dispute open";
  const lateStop = delivery.waypointProgress.find(
    (progress) =>
      progress.status !== "completed" && progress.late_minutes >= 10,
  );
  if (lateStop) {
    const waypoint = delivery.routeWaypoints.find(
      (candidate) => candidate.id === lateStop.waypoint_id,
    );
    return `${waypoint ? `Stop ${waypoint.stop_order}` : "Next stop"} ${formatDelayMinutes(lateStop.late_minutes)} late`;
  }
  if (isLate(delivery)) return "Delivery overdue";
  if (hasStaleLocation(delivery)) return "Location update missing";
  if (
    delivery.item?.temperature_controlled &&
    !delivery.evidence.some((evidence) => evidence.evidence_type === "temperature")
  ) {
    return "Temperature evidence missing";
  }
  return null;
}

function signalAge(value: string | null | undefined, nowMs = Date.now()) {
  if (!value) return "No signal";
  const minutes = Math.max(
    0,
    Math.round((nowMs - new Date(value).getTime()) / 60_000),
  );
  if (minutes < 1) return "Live now";
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m ago`;
}

function deliveryTelemetry(delivery: Delivery, nowMs: number) {
  const location = delivery.location;
  if (!location) {
    return {
      distanceLabel: "Location unavailable",
      etaLabel: "Waiting for carrier signal",
      freshness: "missing" as const,
      sourceLabel: delivery.routeGeometry?.resolution_status === "ready"
        ? "Exact route ready"
        : "Regional route fallback",
      zoneLabel: "Outside tracked zones",
    };
  }

  const ageMinutes = Math.max(
    0,
    (nowMs - new Date(location.updated_at).getTime()) / 60_000,
  );
  const freshness = ageMinutes < 3 ? "live" : ageMinutes < 20 ? "aging" : "stale";
  const activeWaypoint = delivery.routeWaypoints.find((waypoint) =>
    delivery.waypointProgress.find(
      (progress) =>
        progress.waypoint_id === waypoint.id && progress.status !== "completed",
    ),
  );
  const activeWaypointProgress = activeWaypoint
    ? delivery.waypointProgress.find(
        (progress) => progress.waypoint_id === activeWaypoint.id,
      )
    : null;
  if (
    activeWaypoint &&
    activeWaypointProgress?.distance_meters != null &&
    activeWaypointProgress.eta_minutes != null
  ) {
    const distance = activeWaypointProgress.distance_meters;
    const proximityLabels = {
      at_stop: `Inside stop ${activeWaypoint.stop_order} arrival zone`,
      nearby: `Within 1 km of stop ${activeWaypoint.stop_order}`,
      en_route: `Tracking to stop ${activeWaypoint.stop_order}`,
      unknown: "Stop location pending",
    };
    return {
      distanceLabel:
        distance < 1000
          ? `${distance} m remaining`
          : `${(distance / 1000).toFixed(1)} km remaining`,
      etaLabel: `${activeWaypointProgress.eta_minutes} min to stop ${activeWaypoint.stop_order}`,
      freshness,
      sourceLabel: "ONYA live stop estimate",
      zoneLabel: proximityLabels[activeWaypointProgress.proximity_status],
    };
  }
  const goingToPickup = ["accepted", "ready_for_pickup"].includes(
    delivery.request.state,
  );
  const targetTown = goingToPickup
    ? delivery.request.pickup_town
    : delivery.request.destination_town;
  const exactTarget = delivery.routeGeometry?.resolution_status === "ready"
    ? goingToPickup
      ? {
          latitude: delivery.routeGeometry.pickup_latitude,
          longitude: delivery.routeGeometry.pickup_longitude,
        }
      : {
          latitude: delivery.routeGeometry.destination_latitude,
          longitude: delivery.routeGeometry.destination_longitude,
        }
    : null;
  const target =
    exactTarget?.latitude != null && exactTarget.longitude != null
      ? { latitude: exactTarget.latitude, longitude: exactTarget.longitude }
      : regionalTownCoordinates[targetTown.trim().toLowerCase()];
  const usesExactTarget = Boolean(
    exactTarget?.latitude != null && exactTarget.longitude != null,
  );

  if (!target) {
    return {
      distanceLabel: `Tracking toward ${targetTown}`,
      etaLabel:
        location.eta_minutes != null
          ? `${location.eta_minutes} min provider ETA`
          : "ETA needs destination coordinates",
      freshness,
      sourceLabel: "Regional route fallback",
      zoneLabel: "Geofence unavailable",
    };
  }

  const distance = distanceKilometres(location, target);
  const speedKilometresPerHour =
    location.speed_mps != null && location.speed_mps >= 4
      ? location.speed_mps * 3.6
      : 65;
  const estimatedMinutes = Math.max(
    1,
    Math.ceil((distance / speedKilometresPerHour) * 60),
  );
  const zoneName = goingToPickup ? "pickup" : "delivery";

  return {
    distanceLabel:
      distance < 1 ? `${Math.round(distance * 1000)} m remaining` : `${distance.toFixed(1)} km remaining`,
    etaLabel:
      location.eta_minutes != null
        ? `${location.eta_minutes} min provider ETA`
        : `${estimatedMinutes} min ONYA estimate`,
    freshness,
    sourceLabel: usesExactTarget
      ? "Exact private endpoint"
      : "Regional route fallback",
    zoneLabel:
      distance <= 2
        ? `Inside ${zoneName} zone`
        : `${distance.toFixed(1)} km to ${zoneName} zone`,
  };
}

function matchesWorkflow(delivery: Delivery, workflow: WorkflowFilter) {
  if (!workflow) return true;
  if (workflow === "attention") return !!attentionReason(delivery);
  if (workflow === "pickup") {
    return ["accepted", "ready_for_pickup"].includes(delivery.request.state);
  }
  if (workflow === "road") {
    return ["collected", "in_transit", "arriving"].includes(delivery.request.state);
  }
  return delivery.request.state === "delivered_pending_confirmation";
}

function OperationsMap({
  deliveries,
  selectedId,
  onSelect,
  realtimeStatus,
  lastLiveUpdate,
}: {
  deliveries: Delivery[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  realtimeStatus: RealtimeStatus;
  lastLiveUpdate: string | null;
}) {
  const tracked = deliveries.filter((delivery) => delivery.location);
  const latitudes = tracked.map((delivery) => delivery.location!.latitude);
  const longitudes = tracked.map((delivery) => delivery.location!.longitude);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);
  const latitudeRange = Math.max(maxLatitude - minLatitude, 0.3);
  const longitudeRange = Math.max(maxLongitude - minLongitude, 0.3);

  return (
    <section className="operations-map" aria-label="Live carrier positions">
      <div className="operations-map-copy">
        <span className="eyebrow">Live network</span>
        <strong>{tracked.length} carrier signals</strong>
        <small className="realtime-status" data-status={realtimeStatus}>
          <i />{realtimeStatus === "live" ? "Realtime connected" : realtimeStatus === "connecting" ? "Connecting live feed" : "Live feed offline"}
        </small>
        {lastLiveUpdate ? <small>Last movement {signalAge(lastLiveUpdate)}</small> : null}
      </div>
      <div className="operations-map-canvas">
        <span className="map-place map-place-north">Gold Coast</span>
        <span className="map-place map-place-centre">Northern Rivers</span>
        <span className="map-place map-place-south">Yamba</span>
        {tracked.length === 0 ? (
          <div className="map-empty">No active location signals</div>
        ) : null}
        {tracked.map((delivery, index) => {
          const location = delivery.location!;
          const left =
            tracked.length === 1
              ? 52
              : 10 + ((location.longitude - minLongitude) / longitudeRange) * 80;
          const top =
            tracked.length === 1
              ? 48
              : 10 + ((maxLatitude - location.latitude) / latitudeRange) * 80;
          const reason = attentionReason(delivery);
          return (
            <button
              aria-label={`${delivery.carrier.full_name}, ${delivery.request.pickup_town} to ${delivery.request.destination_town}, ${signalAge(location.updated_at)}`}
              className="map-signal"
              data-alert={!!reason}
              data-selected={selectedId === delivery.request.id}
              key={delivery.request.id}
              onClick={() => onSelect(delivery.request.id)}
              style={{ left: `${Math.min(90, Math.max(10, left))}%`, top: `${Math.min(88, Math.max(12, top))}%` }}
              title={`${delivery.carrier.full_name} · ${signalAge(location.updated_at)}`}
              type="button"
            >
              <span>{index + 1}</span>
            </button>
          );
        })}
      </div>
      <div className="operations-map-legend">
        <span><i className="legend-live" />Current</span>
        <span><i className="legend-alert" />Needs attention</span>
      </div>
    </section>
  );
}

function NavIcon({ name }: { name: "overview" | "verify" | "delivery" | "dispute" | "safety" | "payout" }) {
  const paths = {
    overview: "M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z",
    verify: "M12 3 5 6v5c0 4.6 2.9 8 7 10 4.1-2 7-5.4 7-10V6l-7-3Zm-3 9 2 2 4-5",
    delivery: "M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
    dispute: "M12 3 3 20h18L12 3Zm0 6v5m0 3h.01",
    safety: "M12 3 4 6v6c0 4.4 3.1 7.4 8 9 4.9-1.6 8-4.6 8-9V6l-8-3Zm0 5v5m0 3h.01",
    payout: "M4 7h16v11H4zM7 11h10M8 15h3M16 15h1M6 5h12",
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d={paths[name]} />
    </svg>
  );
}

export function DeliveryConsole() {
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [authorised, setAuthorised] = useState<boolean | null>(null);
  const [configurationError, setConfigurationError] = useState("");
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<QueueFilter>("active");
  const [workflowFilter, setWorkflowFilter] = useState<WorkflowFilter>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [note, setNote] = useState("");
  const [authError, setAuthError] = useState("");
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>("connecting");
  const [lastLiveUpdate, setLastLiveUpdate] = useState<string | null>(null);
  const [reassignmentCandidates, setReassignmentCandidates] = useState<
    ReassignmentCandidate[]
  >([]);
  const [replacementOfferId, setReplacementOfferId] = useState("");

  useEffect(() => {
    try {
      const supabase = createBrowserSupabaseClient();
      setClient(supabase);
      void supabase.auth.getSession().then(({ data }) => {
        setSession(data.session);
        setLoading(false);
      });
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession);
      });
      return () => data.subscription.unsubscribe();
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : "Configuration unavailable.");
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const loadDeliveries = useCallback(async () => {
    if (!client || !session) return;
    setLoading(true);
    setActionError("");

    const { data: role, error: roleError } = await client
      .from("user_roles")
      .select("role")
      .eq("user_id", session.user.id)
      .eq("role", "administrator")
      .maybeSingle();
    if (roleError || !role) {
      setAuthorised(false);
      setLoading(false);
      return;
    }
    setAuthorised(true);

    const { data: assignments, error: assignmentError } = await client
      .from("delivery_assignments")
      .select("request_id,offer_id,customer_id,carrier_id,assigned_at")
      .order("assigned_at", { ascending: false });
    if (assignmentError) {
      setActionError(assignmentError.message);
      setLoading(false);
      return;
    }

    const assignmentRows = (assignments ?? []) as AssignmentRow[];
    const requestIds = assignmentRows.map((assignment) => assignment.request_id);
    const profileIds = Array.from(
      new Set(assignmentRows.flatMap((assignment) => [assignment.customer_id, assignment.carrier_id])),
    );
    const offerIds = assignmentRows.map((assignment) => assignment.offer_id);
    if (requestIds.length === 0) {
      setDeliveries([]);
      setLoading(false);
      return;
    }

    const [
      requestResult,
      profileResult,
      offerResult,
      itemResult,
      paymentResult,
      locationResult,
      evidenceResult,
      messageResult,
      eventResult,
      reviewResult,
      actionResult,
      routeGeometryResult,
      routeWaypointResult,
      waypointProgressResult,
      exceptionResult,
    ] = await Promise.all([
      client
        .from("delivery_requests")
        .select("id,state,pickup_town,pickup_postcode,destination_town,destination_postcode,pickup_address,destination_address,pickup_contact,destination_contact,earliest_pickup_at,delivery_deadline_at,proposed_bounty_cents,required_vehicle_type,collection_reference,notes,created_at,updated_at")
        .in("id", requestIds),
      client.from("profiles").select("id,full_name,home_town,postcode,phone").in("id", profileIds),
      client
        .from("offers")
        .select("id,request_id,carrier_id,planned_trip_id,amount_cents,estimated_pickup_at,estimated_delivery_at")
        .in("id", offerIds),
      client
        .from("delivery_items")
        .select("request_id,name,description,approximate_weight_kg,temperature_controlled,minimum_temperature_c,maximum_temperature_c")
        .in("request_id", requestIds),
      client
        .from("protected_payments")
        .select("request_id,state,amount_cents,platform_fee_cents,carrier_earning_cents")
        .in("request_id", requestIds),
      client
        .from("current_delivery_locations")
        .select("request_id,latitude,longitude,eta_minutes,accuracy_m,heading_degrees,speed_mps,captured_at,updated_at")
        .in("request_id", requestIds),
      client
        .from("delivery_evidence")
        .select("id,request_id,uploader_id,stage,evidence_type,storage_path,temperature_c,waypoint_id,note,captured_at")
        .in("request_id", requestIds)
        .order("captured_at", { ascending: false }),
      client
        .from("delivery_messages")
        .select("id,request_id,sender_id,message_type,body,created_at")
        .in("request_id", requestIds)
        .order("created_at", { ascending: false }),
      client
        .from("delivery_events")
        .select("id,request_id,actor_id,event_type,from_state,to_state,created_at")
        .in("request_id", requestIds)
        .order("created_at", { ascending: false }),
      client
        .from("reviews")
        .select("reviewee_id,overall_rating,publication_state")
        .in("reviewee_id", profileIds),
      client
        .from("admin_delivery_actions")
        .select("id,request_id,administrator_id,action_type,note,created_at")
        .in("request_id", requestIds)
        .order("created_at", { ascending: false }),
      client
        .from("delivery_route_geometry")
        .select("request_id,resolution_status,provider,pickup_latitude,pickup_longitude,destination_latitude,destination_longitude,distance_meters,duration_seconds,resolved_at")
        .in("request_id", requestIds),
      client
        .from("delivery_route_waypoints")
        .select("id,request_id,stop_order,address_line,town,postcode,contact_name,contact_phone,instructions,resolution_status")
        .in("request_id", requestIds)
        .order("stop_order", { ascending: true }),
      client
        .from("delivery_waypoint_progress")
        .select("waypoint_id,request_id,status,arrived_at,completed_at,arrival_accuracy_m,proof_evidence_id,planned_arrival_at,predicted_arrival_at,eta_minutes,distance_meters,proximity_status,late_minutes,intelligence_updated_at")
        .in("request_id", requestIds),
      client
        .from("delivery_exceptions")
        .select("id,request_id,waypoint_id,exception_type,status,severity,summary,detail,detected_at,acknowledged_at,resolved_at,updated_at")
        .in("request_id", requestIds)
        .order("detected_at", { ascending: false }),
    ]);

    const firstError =
      requestResult.error ??
      profileResult.error ??
      offerResult.error ??
      itemResult.error ??
      paymentResult.error ??
      locationResult.error ??
      evidenceResult.error ??
      messageResult.error ??
      eventResult.error ??
      reviewResult.error ??
      actionResult.error ??
      routeGeometryResult.error ??
      routeWaypointResult.error ??
      waypointProgressResult.error ??
      exceptionResult.error;
    if (firstError) {
      setActionError(firstError.message);
      setLoading(false);
      return;
    }

    const offers = (offerResult.data ?? []) as OfferRow[];
    const tripIds = offers
      .map((offer) => offer.planned_trip_id)
      .filter((id): id is string => !!id);
    const tripResult =
      tripIds.length > 0
        ? await client
            .from("planned_trips")
            .select("id,vehicle_type,available_weight_kg,refrigerated,insulated")
            .in("id", tripIds)
        : { data: [] as TripRow[], error: null };
    if (tripResult.error) {
      setActionError(tripResult.error.message);
      setLoading(false);
      return;
    }

    const requests = (requestResult.data ?? []) as RequestRow[];
    const profiles = (profileResult.data ?? []) as ProfileRow[];
    const items = (itemResult.data ?? []) as ItemRow[];
    const payments = (paymentResult.data ?? []) as PaymentRow[];
    const locations = (locationResult.data ?? []) as LocationRow[];
    const evidence = (evidenceResult.data ?? []) as EvidenceRow[];
    const messages = (messageResult.data ?? []) as MessageRow[];
    const events = (eventResult.data ?? []) as EventRow[];
    const reviews = (reviewResult.data ?? []) as ReviewRow[];
    const actions = (actionResult.data ?? []) as AdminActionRow[];
    const routeGeometry = (routeGeometryResult.data ?? []) as RouteGeometryRow[];
    const routeWaypoints = (routeWaypointResult.data ?? []) as RouteWaypointRow[];
    const waypointProgress = (waypointProgressResult.data ?? []) as WaypointProgressRow[];
    const exceptions = (exceptionResult.data ?? []) as DeliveryExceptionRow[];
    const trips = (tripResult.data ?? []) as TripRow[];

    const nextDeliveries = assignmentRows.flatMap((assignment) => {
      const request = requests.find((row) => row.id === assignment.request_id);
      const offer = offers.find((row) => row.id === assignment.offer_id);
      const customer = profiles.find((row) => row.id === assignment.customer_id);
      const carrier = profiles.find((row) => row.id === assignment.carrier_id);
      if (!request || !offer || !customer || !carrier) return [];
      return [{
        request,
        assignment,
        offer,
        customer,
        carrier,
        item: items.find((row) => row.request_id === request.id) ?? null,
        trip: trips.find((row) => row.id === offer.planned_trip_id) ?? null,
        payment: payments.find((row) => row.request_id === request.id) ?? null,
        location: locations.find((row) => row.request_id === request.id) ?? null,
        routeGeometry:
          routeGeometry.find((row) => row.request_id === request.id) ?? null,
        routeWaypoints: routeWaypoints.filter(
          (row) => row.request_id === request.id,
        ),
        waypointProgress: waypointProgress.filter(
          (row) => row.request_id === request.id,
        ),
        evidence: evidence.filter((row) => row.request_id === request.id),
        messages: messages.filter((row) => row.request_id === request.id),
        events: events.filter((row) => row.request_id === request.id),
        actions: actions.filter((row) => row.request_id === request.id),
        exceptions: exceptions.filter((row) => row.request_id === request.id),
        customerRating: ratingFor(customer.id, reviews),
        carrierRating: ratingFor(carrier.id, reviews),
      } satisfies Delivery];
    });

    nextDeliveries.sort((a, b) => {
      const aActive = activeStates.has(a.request.state) ? 0 : 1;
      const bActive = activeStates.has(b.request.state) ? 0 : 1;
      return aActive - bActive || new Date(b.request.updated_at).getTime() - new Date(a.request.updated_at).getTime();
    });
    setDeliveries(nextDeliveries);
    const freshestLocation = [...locations].sort(
      (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
    )[0];
    setLastLiveUpdate(freshestLocation?.updated_at ?? null);
    setSelectedId((current) =>
      current && nextDeliveries.some((delivery) => delivery.request.id === current)
        ? current
        : (nextDeliveries[0]?.request.id ?? null),
    );
    setLoading(false);
  }, [client, session]);

  useEffect(() => {
    if (session) void loadDeliveries();
    else setAuthorised(null);
  }, [session, loadDeliveries]);

  useEffect(() => {
    if (!client || !session || authorised !== true) return;

    setRealtimeStatus("connecting");
    const channel = client
      .channel(`admin-delivery-telemetry:${session.user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "current_delivery_locations",
        },
        (payload) => {
          const requestId =
            payload.eventType === "DELETE"
              ? (payload.old as { request_id?: string }).request_id
              : (payload.new as LocationRow).request_id;
          if (!requestId) return;

          const nextLocation =
            payload.eventType === "DELETE" ? null : (payload.new as LocationRow);
          setDeliveries((current) =>
            current.map((delivery) =>
              delivery.request.id === requestId
                ? { ...delivery, location: nextLocation }
                : delivery,
            ),
          );
          const receivedAt = nextLocation?.updated_at ?? new Date().toISOString();
          setLastLiveUpdate(receivedAt);
          setNowMs(Date.now());
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "delivery_waypoint_progress",
        },
        (payload) => {
          const nextProgress = payload.new as WaypointProgressRow;
          setDeliveries((current) =>
            current.map((delivery) =>
              delivery.request.id === nextProgress.request_id
                ? {
                    ...delivery,
                    waypointProgress: delivery.waypointProgress.map((progress) =>
                      progress.waypoint_id === nextProgress.waypoint_id
                        ? nextProgress
                        : progress,
                    ),
                  }
                : delivery,
            ),
          );
          setNowMs(Date.now());
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "delivery_exceptions",
        },
        (payload) => {
          const nextException = payload.new as DeliveryExceptionRow;
          if (!nextException.request_id) return;
          setDeliveries((current) =>
            current.map((delivery) => {
              if (delivery.request.id !== nextException.request_id) {
                return delivery;
              }
              const exists = delivery.exceptions.some(
                (item) => item.id === nextException.id,
              );
              return {
                ...delivery,
                exceptions: exists
                  ? delivery.exceptions.map((item) =>
                      item.id === nextException.id ? nextException : item,
                    )
                  : [nextException, ...delivery.exceptions],
              };
            }),
          );
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("offline");
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [authorised, client, session]);

  const counts = useMemo(
    () => ({
      active: deliveries.filter((delivery) => activeStates.has(delivery.request.state)).length,
      attention: deliveries.filter((delivery) => !!attentionReason(delivery)).length,
      disputed: deliveries.filter((delivery) => delivery.request.state === "disputed").length,
      completed: deliveries.filter((delivery) => delivery.request.state === "completed").length,
    }),
    [deliveries, nowMs],
  );

  const visibleDeliveries = useMemo(
    () =>
      deliveries.filter((delivery) => {
        const matchesQueue =
          filter === "active"
            ? activeStates.has(delivery.request.state)
            : filter === "attention"
              ? !!attentionReason(delivery)
              : delivery.request.state === filter;
        return matchesQueue && matchesWorkflow(delivery, workflowFilter);
      }),
    [deliveries, filter, workflowFilter, nowMs],
  );

  const workflowCounts = useMemo(
    () => ({
      pickup: deliveries.filter((delivery) => matchesWorkflow(delivery, "pickup")).length,
      road: deliveries.filter((delivery) => matchesWorkflow(delivery, "road")).length,
      handoff: deliveries.filter((delivery) => matchesWorkflow(delivery, "handoff")).length,
      attention: deliveries.filter((delivery) => matchesWorkflow(delivery, "attention")).length,
    }),
    [deliveries, nowMs],
  );

  const selected =
    visibleDeliveries.find((delivery) => delivery.request.id === selectedId) ??
    visibleDeliveries[0] ??
    null;
  const selectedTelemetry = selected ? deliveryTelemetry(selected, nowMs) : null;
  const activeException = selected?.exceptions.find(
    (item) => item.status !== "resolved",
  ) ?? null;

  useEffect(() => {
    if (!client || !selected) {
      setReassignmentCandidates([]);
      setReplacementOfferId("");
      return;
    }
    if (!["accepted", "ready_for_pickup"].includes(selected.request.state)) {
      setReassignmentCandidates([]);
      setReplacementOfferId("");
      return;
    }

    let cancelled = false;
    void client
      .rpc("list_admin_reassignment_candidates", {
        p_request_id: selected.request.id,
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          setActionError(error.message);
          return;
        }
        const candidates = (data ?? []) as ReassignmentCandidate[];
        setReassignmentCandidates(candidates);
        setReplacementOfferId((current) =>
          candidates.some((candidate) => candidate.offer_id === current)
            ? current
            : (candidates[0]?.offer_id ?? ""),
        );
      });

    return () => {
      cancelled = true;
    };
  }, [client, selected]);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    if (!client) return;
    setBusy(true);
    setAuthError("");
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) setAuthError(error.message);
    setBusy(false);
  }

  async function signOut() {
    await client?.auth.signOut();
    setDeliveries([]);
  }

  async function previewEvidence(evidence: EvidenceRow) {
    if (!client || !evidence.storage_path) return;
    const { data, error } = await client.storage
      .from("request-evidence")
      .createSignedUrl(evidence.storage_path, 60);
    if (error) {
      setActionError(error.message);
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function recordAction(actionType: AdminActionType) {
    if (!client || !selected) return;
    if (!note.trim()) {
      setActionError("Add an operations note before recording this action.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("record_admin_delivery_action", {
      p_request_id: selected.request.id,
      p_action_type: actionType,
      p_note: note.trim(),
    });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage(
        actionType === "dispute_escalated"
          ? "Delivery escalated to dispute review."
          : `${titleCase(actionType)} logged.`,
      );
      setNote("");
      await loadDeliveries();
    }
    setBusy(false);
  }

  async function updateException(status: "acknowledged" | "resolved") {
    if (!client || !activeException) return;
    if (!note.trim()) {
      setActionError("Add a recovery note before updating this exception.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("admin_update_delivery_exception", {
      p_exception_id: activeException.id,
      p_note: note.trim(),
      p_status: status,
    });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage(
        status === "acknowledged"
          ? "Exception acknowledged. Participants can see Operations is responding."
          : "Exception resolved and added to the audit trail.",
      );
      setNote("");
      await loadDeliveries();
    }
    setBusy(false);
  }

  async function reassignDelivery() {
    if (!client || !selected || !replacementOfferId) return;
    if (!note.trim()) {
      setActionError("Add a reassignment reason before changing the carrier.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    const { error } = await client.rpc("admin_reassign_delivery", {
      p_note: note.trim(),
      p_offer_id: replacementOfferId,
      p_request_id: selected.request.id,
    });
    if (error) {
      setActionError(error.message);
    } else {
      setActionMessage("Carrier reassigned. All three participants were notified.");
      setNote("");
      await loadDeliveries();
    }
    setBusy(false);
  }

  if (loading && !session) {
    return <div className="state-screen">Loading ONYA Operations…</div>;
  }
  if (configurationError) {
    return <div className="state-screen"><div className="state-card"><h1>Connect Operations</h1><p>{configurationError}</p></div></div>;
  }
  if (!session) {
    return (
      <div className="login-shell">
        <div className="login-brand">ONYA</div>
        <form className="login-panel" onSubmit={signIn}>
          <span className="eyebrow">Restricted operations access</span>
          <h1>Delivery oversight desk</h1>
          <p>Sign in with an administrator account to inspect private delivery operations.</p>
          <label>Work email<input autoComplete="email" onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
          <label>Password<input autoComplete="current-password" onChange={(event) => setPassword(event.target.value)} type="password" value={password} /></label>
          {authError ? <div className="form-error">{authError}</div> : null}
          <button className="button button-primary" disabled={busy} type="submit">{busy ? "Signing in…" : "Enter operations"}</button>
        </form>
      </div>
    );
  }
  if (authorised === false) {
    return <div className="state-screen"><div className="state-card"><h1>Administrator role required</h1><button className="button button-primary" onClick={signOut} type="button">Sign out</button></div></div>;
  }

  const progressIndex = selected ? stageOrder.indexOf(selected.request.state) : -1;
  const timeline = selected
    ? [
        ...selected.evidence.map((evidence) => ({
          id: evidence.id,
          createdAt: evidence.captured_at,
          kind: "evidence",
          title: `${titleCase(evidence.stage)} ${titleCase(evidence.evidence_type)}`,
          detail:
            evidence.evidence_type === "temperature"
              ? `${evidence.temperature_c}°C${evidence.note ? ` · ${evidence.note}` : ""}`
              : evidence.note ?? "Photo evidence captured",
          evidence,
        })),
        ...selected.events.map((event) => ({
          id: event.id,
          createdAt: event.created_at,
          kind: "event",
          title: titleCase(event.event_type),
          detail: event.to_state ? `State changed to ${titleCase(event.to_state)}` : "Delivery event recorded",
          evidence: null,
        })),
        ...selected.actions.map((action) => ({
          id: action.id,
          createdAt: action.created_at,
          kind: "admin",
          title: titleCase(action.action_type),
          detail: action.note,
          evidence: null,
        })),
        ...selected.messages.map((message) => ({
          id: message.id,
          createdAt: message.created_at,
          kind: "message",
          title: message.message_type === "system" ? "ONYA update" : "Delivery message",
          detail: message.body,
          evidence: null,
        })),
      ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    : [];
  const latestMessage = selected?.messages[0] ?? null;

  return (
    <main className="operations-shell">
      <aside className="operations-sidebar">
        <div>
          <a className="operations-brand" href="/">ONYA</a>
          <span className="operations-wordmark">Operations</span>
        </div>
        <nav aria-label="Operations">
          <a href="/"><NavIcon name="overview" />Overview</a>
          <a href="/verifications"><NavIcon name="verify" />Verifications</a>
          <a aria-current="page" href="/deliveries"><NavIcon name="delivery" />Deliveries</a>
          <a href="/disputes"><NavIcon name="dispute" />Disputes</a>
          <a href="/safety"><NavIcon name="safety" />Safety</a>
          <a href="/payouts"><NavIcon name="payout" />Payouts</a>
        </nav>
        <div className="sidebar-footer">
          <button onClick={signOut} type="button">Sign out</button>
        </div>
      </aside>

      <section className="operations-workspace">
        <header className="operations-header">
          <div><span className="eyebrow">Live marketplace control</span><h1>Operations command centre</h1></div>
          <div className="operator-chip"><span className="operator-mark">OP</span><span><strong>Operations</strong><small>Administrator</small></span></div>
        </header>

        <div className="delivery-command-page">
          <section className="workflow-strip" aria-label="Active delivery workflow">
            <div className="workflow-intro">
              <span className="eyebrow">Today&apos;s movement</span>
              <strong>{counts.active} active deliveries</strong>
            </div>
            {([
              ["pickup", "To pickup", "Carrier assigned"],
              ["road", "On the road", "Collected or moving"],
              ["handoff", "Handoff", "Awaiting confirmation"],
              ["attention", "Exceptions", "Operator action"],
            ] as const).map(([value, label, detail]) => (
              <button
                aria-pressed={workflowFilter === value}
                className="workflow-step"
                data-alert={value === "attention"}
                key={value}
                onClick={() => {
                  setFilter(value === "attention" ? "attention" : "active");
                  setWorkflowFilter((current) => current === value ? null : value);
                }}
                type="button"
              >
                <span>{label}</span>
                <strong>{workflowCounts[value]}</strong>
                <small>{detail}</small>
              </button>
            ))}
          </section>

          <div className="delivery-layout">
          <section className="delivery-queue" aria-label="Delivery oversight queue">
            <div className="queue-heading">
              <div><span className="eyebrow">Assigned deliveries</span><strong>{counts.active} active now</strong></div>
              <button aria-label="Refresh deliveries" onClick={loadDeliveries} type="button">↻</button>
            </div>
            <div className="queue-filters" role="tablist">
              {(["active", "attention", "disputed", "completed"] as QueueFilter[]).map((value) => (
                <button aria-selected={filter === value} key={value} onClick={() => { setFilter(value); setWorkflowFilter(null); }} role="tab" type="button">
                  <span>{titleCase(value)}</span><strong>{counts[value]}</strong>
                </button>
              ))}
            </div>
            <div className="delivery-queue-list">
              {actionError ? (
                <div className="queue-load-error" role="alert">
                  <strong>Live delivery data could not load</strong>
                  <span>{actionError}</span>
                  <button onClick={loadDeliveries} type="button">Try again</button>
                </div>
              ) : null}
              {loading ? <div className="empty-queue">Loading live deliveries…</div> : null}
              {!loading && visibleDeliveries.length === 0 ? <div className="empty-queue">No deliveries match this queue.</div> : null}
              {visibleDeliveries.map((delivery) => {
                const reason = attentionReason(delivery);
                return (
                  <button
                    className="delivery-queue-item"
                    data-selected={selected?.request.id === delivery.request.id}
                    key={delivery.request.id}
                    onClick={() => {
                      setSelectedId(delivery.request.id);
                      setActionError("");
                      setActionMessage("");
                      setNote("");
                    }}
                    type="button"
                  >
                    <span className="delivery-route-mark">↗</span>
                    <span className="delivery-queue-copy">
                      <small>{shortId(delivery.request.id)} · {titleCase(delivery.request.state)}</small>
                      <strong>{delivery.request.pickup_town} → {delivery.request.destination_town}</strong>
                      <span>{delivery.carrier.full_name} · {delivery.item?.name ?? "General delivery"}</span>
                    </span>
                    {reason ? <span className="delivery-alert-tag">{reason}</span> : <span className="delivery-ok-tag">On track</span>}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="delivery-detail">
            {!selected ? (
              <div className="empty-review"><h2>Choose a delivery to inspect</h2></div>
            ) : (
              <>
                <div className="delivery-detail-scroll">
                  <OperationsMap
                    deliveries={deliveries.filter((delivery) => activeStates.has(delivery.request.state))}
                    lastLiveUpdate={lastLiveUpdate}
                    onSelect={(id) => {
                      setFilter("active");
                      setWorkflowFilter(null);
                      setSelectedId(id);
                    }}
                    realtimeStatus={realtimeStatus}
                    selectedId={selected.request.id}
                  />
                  <div className="delivery-detail-header">
                    <div>
                      <span className="eyebrow">{shortId(selected.request.id)} · {titleCase(selected.request.state)}</span>
                      <h2>{selected.request.pickup_town}<span>→</span>{selected.request.destination_town}</h2>
                      <p>{selected.item?.name ?? "General delivery"}{selected.item?.approximate_weight_kg ? ` · ${selected.item.approximate_weight_kg} kg` : ""}</p>
                    </div>
                    <div className="delivery-health">
                      <span className={attentionReason(selected) ? "health-alert" : "health-ok"}>{attentionReason(selected) ?? "On track"}</span>
                      <strong>{selectedTelemetry?.etaLabel ?? "ETA unavailable"}</strong>
                    </div>
                  </div>

                  {selectedTelemetry ? (
                    <section className="live-telemetry" aria-label="Live delivery telemetry">
                      <div data-state={realtimeStatus}>
                        <span>Live feed</span>
                        <strong>{realtimeStatus === "live" ? "Connected" : realtimeStatus === "connecting" ? "Connecting" : "Offline"}</strong>
                        <small>Automatic carrier updates</small>
                      </div>
                      <div data-state={selectedTelemetry.freshness}>
                        <span>Signal</span>
                        <strong>{selected.location ? signalAge(selected.location.updated_at, nowMs) : "Missing"}</strong>
                        <small>{selectedTelemetry.freshness === "live" ? "Fresh position" : selectedTelemetry.freshness === "aging" ? "Position is aging" : "Operator follow-up needed"}</small>
                      </div>
                      <div>
                        <span>Route distance</span>
                        <strong>{selectedTelemetry.distanceLabel}</strong>
                        <small>{selectedTelemetry.zoneLabel}</small>
                      </div>
                      <div data-state={selectedTelemetry.zoneLabel.startsWith("Inside") ? "arrived" : undefined}>
                        <span>Arrival intelligence</span>
                        <strong>{selectedTelemetry.etaLabel}</strong>
                        <small>{selected.location?.eta_minutes != null ? "Carrier/provider supplied" : selectedTelemetry.sourceLabel}</small>
                      </div>
                    </section>
                  ) : null}

                  {selected.routeWaypoints.length > 0 ? (
                    <section className="delivery-itinerary" aria-label="Ordered delivery itinerary">
                      <div className="section-heading">
                        <div>
                          <span className="eyebrow">Multi-stop dispatch</span>
                          <h3>{selected.routeWaypoints.length + 2} stops in route order</h3>
                        </div>
                        <span>{selected.routeGeometry?.resolution_status === "ready" ? "Google route ready" : "Route pending"}</span>
                      </div>
                      <div className="delivery-itinerary-list">
                        {[
                          {
                            id: `${selected.request.id}-pickup`,
                            label: "Pickup",
                            meta: selected.request.pickup_address?.address_line ?? "Address secured",
                            town: selected.request.pickup_town,
                          },
                          ...selected.routeWaypoints.map((waypoint, index) => ({
                            id: waypoint.id,
                            label: `Stop ${index + 1} · ${waypoint.contact_name}`,
                            meta: waypoint.address_line,
                            progress: selected.waypointProgress.find(
                              (progress) => progress.waypoint_id === waypoint.id,
                            ) ?? null,
                            town: waypoint.town,
                          })),
                          {
                            id: `${selected.request.id}-destination`,
                            label: "Final delivery",
                            meta: selected.request.destination_address?.address_line ?? "Address secured",
                            town: selected.request.destination_town,
                          },
                        ].map((stop, index) => (
                          <div
                            className="delivery-itinerary-stop"
                            data-status={"progress" in stop ? stop.progress?.status : undefined}
                            key={stop.id}
                          >
                            <span>{String(index + 1).padStart(2, "0")}</span>
                            <div>
                              <small>{stop.label}</small>
                              <strong>{stop.town}</strong>
                              <p>{stop.meta}</p>
                            </div>
                            {"progress" in stop && stop.progress ? (
                              <div className="itinerary-stop-intelligence">
                                <em>{stop.progress.status}</em>
                                {stop.progress.eta_minutes != null ? (
                                  <strong>{stop.progress.eta_minutes} min ETA</strong>
                                ) : null}
                                {stop.progress.distance_meters != null ? (
                                  <small>
                                    {stop.progress.distance_meters < 1000
                                      ? `${stop.progress.distance_meters} m away`
                                      : `${(stop.progress.distance_meters / 1000).toFixed(1)} km away`}
                                  </small>
                                ) : null}
                                {stop.progress.late_minutes > 0 ? (
                                  <span>{formatDelayMinutes(stop.progress.late_minutes)} late</span>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </section>
                  ) : null}

                  {activeException ? (
                    <section
                      className="delivery-exception-panel"
                      data-severity={activeException.severity}
                      data-status={activeException.status}
                    >
                      <div>
                        <span className="eyebrow">Active recovery</span>
                        <h3>{activeException.summary}</h3>
                        <p>{activeException.detail}</p>
                      </div>
                      <strong>{titleCase(activeException.status)}</strong>
                    </section>
                  ) : null}

                  <div className="delivery-metrics">
                    <div><span>Deadline</span><strong>{formatDateTime(selected.request.delivery_deadline_at)}</strong></div>
                    <div><span>Protected payment</span><strong>{formatMoney(selected.payment?.amount_cents ?? selected.offer.amount_cents)} · {titleCase(selected.payment?.state ?? "pending")}</strong></div>
                    <div><span>Carrier earning</span><strong>{formatMoney(selected.payment?.carrier_earning_cents)}</strong></div>
                    <div><span>Vehicle</span><strong>{titleCase(selected.trip?.vehicle_type ?? selected.request.required_vehicle_type ?? "Not supplied")}</strong></div>
                  </div>

                  <div className="delivery-progress" aria-label="Delivery progress">
                    {stageOrder.slice(0, 6).map((stage, index) => (
                      <div data-complete={index <= progressIndex} data-current={index === progressIndex} key={stage}>
                        <span>{index + 1}</span><small>{titleCase(stage)}</small>
                      </div>
                    ))}
                  </div>

                  <div className="delivery-content-grid">
                    <section className="delivery-people">
                      <div className="section-heading"><div><span className="eyebrow">Participants</span><h3>People &amp; trust</h3></div></div>
                      <div className="person-card">
                        <span className="person-role">Customer</span>
                        <strong>{selected.customer.full_name}</strong>
                        <small>{selected.customer.home_town} · {selected.customerRating ? `★ ${selected.customerRating.toFixed(1)}` : "No published rating"}</small>
                        <span>{selected.request.destination_contact?.name ?? "Destination contact"}</span>
                      </div>
                      <div className="person-card">
                        <span className="person-role">Carrier</span>
                        <strong>{selected.carrier.full_name}</strong>
                        <small>{selected.carrier.home_town} · {selected.carrierRating ? `★ ${selected.carrierRating.toFixed(1)}` : "No published rating"}</small>
                        <span>{selected.trip?.refrigerated ? "Refrigerated vehicle" : "Standard vehicle"}</span>
                      </div>
                      <div className="location-card">
                        <span className="person-role">Live location</span>
                        <strong>{selected.location ? `${selected.location.latitude.toFixed(4)}, ${selected.location.longitude.toFixed(4)}` : "No current signal"}</strong>
                        <small>{selected.location ? `Updated ${signalAge(selected.location.updated_at, nowMs)}${selected.location.accuracy_m != null ? ` · ±${Math.round(selected.location.accuracy_m)} m` : ""}` : "Carrier location has not been recorded"}</small>
                        {selected.location?.speed_mps != null ? <span>{Math.round(selected.location.speed_mps * 3.6)} km/h live speed</span> : null}
                      </div>
                    </section>

                    <section className="evidence-timeline">
                      <div className="section-heading"><div><span className="eyebrow">Evidence &amp; events</span><h3>Operational timeline</h3></div><span>{timeline.length} records</span></div>
                      <div className="timeline-list">
                        {timeline.length === 0 ? <div className="history-empty">No operational evidence recorded.</div> : null}
                        {timeline.map((entry) => (
                          <div className="timeline-row" data-kind={entry.kind} key={entry.id}>
                            <span className="timeline-mark" />
                            <div>
                              <strong>{entry.title}</strong>
                              <p>{entry.detail}</p>
                              <small>{formatDateTime(entry.createdAt)}</small>
                            </div>
                            {entry.evidence?.storage_path ? <button onClick={() => previewEvidence(entry.evidence!)} type="button">Secure preview</button> : null}
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>

                  {latestMessage ? (
                    <section className="delivery-message-strip">
                      <span className="eyebrow">Latest message</span>
                      <strong>{latestMessage.body}</strong>
                      <small>{formatDateTime(latestMessage.created_at)}</small>
                    </section>
                  ) : null}
                </div>

                <div className="delivery-actions">
                  {activeException ? (
                    <div className="exception-action-strip">
                      <div>
                        <span className="eyebrow">Exception workflow</span>
                        <strong>{activeException.summary}</strong>
                      </div>
                      <div>
                        <button
                          className="button button-outline"
                          disabled={busy || activeException.status === "acknowledged"}
                          onClick={() => updateException("acknowledged")}
                          type="button"
                        >
                          Acknowledge
                        </button>
                        <button
                          className="button button-primary"
                          disabled={busy}
                          onClick={() => updateException("resolved")}
                          type="button"
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  ) : null}
                  {reassignmentCandidates.length > 0 ? (
                    <div className="reassignment-control">
                      <div>
                        <span className="eyebrow">Pre-collection recovery</span>
                        <strong>Verified replacement carrier</strong>
                      </div>
                      <select
                        aria-label="Replacement carrier"
                        onChange={(event) => setReplacementOfferId(event.target.value)}
                        value={replacementOfferId}
                      >
                        {reassignmentCandidates.map((candidate) => (
                          <option key={candidate.offer_id} value={candidate.offer_id}>
                            {candidate.carrier_name} · {candidate.home_town} · {formatMoney(candidate.amount_cents)}
                          </option>
                        ))}
                      </select>
                      <button
                        className="button button-primary"
                        disabled={busy || !replacementOfferId}
                        onClick={reassignDelivery}
                        type="button"
                      >
                        Reassign carrier
                      </button>
                    </div>
                  ) : null}
                  <label><span>Operations note</span><textarea maxLength={1000} onChange={(event) => setNote(event.target.value)} placeholder="Record what happened and why…" rows={2} value={note} /></label>
                  {actionError ? <div className="form-error">{actionError}</div> : null}
                  {actionMessage ? <div className="form-success">{actionMessage}</div> : null}
                  <div className="delivery-action-buttons">
                    <button className="button button-ghost" disabled={busy} onClick={() => recordAction("customer_contacted")} type="button">Log customer contact</button>
                    <button className="button button-outline" disabled={busy} onClick={() => recordAction("carrier_contacted")} type="button">Log carrier contact</button>
                    <button className="button button-primary danger-fill" disabled={busy || selected.request.state === "disputed" || selected.request.state === "completed"} onClick={() => recordAction("dispute_escalated")} type="button">Escalate dispute</button>
                  </div>
                </div>
              </>
            )}
          </section>
          </div>
        </div>
      </section>
    </main>
  );
}
