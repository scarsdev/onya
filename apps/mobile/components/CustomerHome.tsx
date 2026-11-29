import { Disclosure } from "./Disclosure";
import { Ionicons } from "@expo/vector-icons";
import { Link, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";
import { NotificationBell } from "./NotificationBell";
import { HomeModeSwitch } from "./HomeModeSwitch";
import { CustomerAccount } from "./CustomerAccount";
import { EarnInvitation, HomeGreeting, HomeHero, PickupArtwork, PickupShortcuts } from "./HomeDiscovery";
import { listNearbyCarrierTrips } from "../lib/deliveries";
import type { NearbyCarrierTrip } from "../lib/deliveries";
import {
  getOwnedRequestCounts,
  listOwnedRequests,
  type OwnedRequestCounts,
} from "../lib/requests";
import { listReviewableDeliveries } from "../lib/reviews";
import type { ReviewableDelivery } from "../lib/reviews";
import { requireSupabase } from "../lib/supabase";
import { palette } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";

const requestStateLabels: Record<string, string> = {
  draft: "Draft",
  open: "Open for offers",
  offer_selected: "Carrier selected",
  payment_required: "Payment required",
  accepted: "Payment protected",
  ready_for_pickup: "Ready for pickup",
  collected: "Collected",
  in_transit: "In transit",
  arriving: "Arriving",
  delivered_pending_confirmation: "Confirm delivery",
  completed: "Completed",
  disputed: "Disputed",
  cancelled: "Cancelled",
};

export function CustomerHome({
  showCarrierMode = false,
}: {
  showCarrierMode?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const { session, signOut } = useAuth();
  const scrollRef = useRef<ScrollView>(null);
  const [fullName, setFullName] = useState("there");
  const [requests, setRequests] = useState<
    Awaited<ReturnType<typeof listOwnedRequests>>
  >([]);
  const [reviewable, setReviewable] = useState<ReviewableDelivery[]>([]);
  const [nearbyTrips, setNearbyTrips] = useState<NearbyCarrierTrip[]>([]);
  const [requestCounts, setRequestCounts] =
    useState<OwnedRequestCounts | null>(null);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [nearbyTripsLoading, setNearbyTripsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState<string | null>(null);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [nearbyTripsError, setNearbyTripsError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setRequestsLoading(true);
      setNearbyTripsLoading(section === "carriers");
      setRequestsError(null);
      setReviewsError(null);
      setNearbyTripsError(null);
      void Promise.allSettled([
        requireSupabase()
          .from("profiles")
          .select("full_name")
          .eq("id", session?.user.id ?? "")
          .single(),
        listOwnedRequests(),
        getOwnedRequestCounts(),
        listReviewableDeliveries(),
        section === "carriers" ? listNearbyCarrierTrips() : Promise.resolve<NearbyCarrierTrip[]>([]),
      ]).then(([
        profileResult,
        requestResult,
        countsResult,
        reviewResult,
        tripResult,
      ]) => {
        if (!active) return;

        if (profileResult.status === "fulfilled" && !profileResult.value.error) {
          setFullName(
            profileResult.value.data?.full_name?.split(" ")[0] ?? "there",
          );
        }

        if (requestResult.status === "fulfilled") {
          setRequests(requestResult.value);
        }
        if (countsResult.status === "fulfilled") {
          setRequestCounts(countsResult.value);
        }
        if (
          requestResult.status === "rejected" ||
          countsResult.status === "rejected"
        ) {
          setRequestsError(
            "We couldn't refresh all of your delivery activity.",
          );
        }

        if (reviewResult.status === "fulfilled") {
          setReviewable(reviewResult.value);
        } else {
          setReviewsError("Reviews couldn't be checked right now.");
        }

        if (tripResult.status === "fulfilled") {
          setNearbyTrips(tripResult.value);
        } else {
          setNearbyTripsError("Nearby carrier runs couldn't be refreshed.");
        }

        setRequestsLoading(false);
        setNearbyTripsLoading(false);
      });
      return () => {
        active = false;
      };
    }, [refreshKey, section, session?.user.id]),
  );

  const awaitingReview = reviewable.find((item) => !item.my_review_id);
  const activeRequests = requests.filter(request => !["draft", "completed", "cancelled"].includes(request.state));
  const nextRequest = activeRequests[0];

  const retryHome = useCallback(() => {
    setRefreshKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (section === "carriers") {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  }, [nearbyTripsLoading, requestsLoading, section]);

  if (section === "account") return <CustomerAccount name={fullName} canEarn={showCarrierMode} onSignOut={() => void signOut()} />;

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.surface}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.shell}>
        <ScrollView
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 24 },
          ]}
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{ backgroundColor: palette.canvas, height: insets.top }}
          />
          <View style={styles.hero}>
            <View style={styles.topBar}>
              <View><Text style={styles.brand}>ONYA<Text style={{ color: palette.brand }}>.</Text></Text><HomeGreeting name={fullName} /></View>
              <View style={styles.modeGroup}>
                <NotificationBell />
              </View>
            </View>
            <HomeModeSwitch mode="customer" canEarn={showCarrierMode} />
            {nextRequest ? <Link asChild href={{ pathname: "/requests/[id]/published", params: { id: nextRequest.id } }}>
              <Pressable accessibilityRole="link" style={styles.nextDelivery}>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={styles.requestStatus}>{requestStateLabels[nextRequest.state] ?? "Your delivery"}</Text>
                  <Text style={styles.nextDeliveryRoute}>{nextRequest.pickup_town} → {nextRequest.destination_town}</Text>
                  <Text style={styles.heroSubtitle}>View delivery & next step</Text>
                </View>
                <Ionicons name="arrow-forward" size={24} color={palette.ink} />
              </Pressable>
            </Link> : null}
            <HomeHero mode="customer" />
          </View>

          <PickupShortcuts />

          <View style={styles.requestHeader}>
            <Text style={styles.requestHeaderTitle}>Your deliveries</Text>
            <Link href="/activity?mode=customer" style={styles.requestHeaderMeta}>View all{requestCounts ? ` (${requestCounts.total})` : ""} →</Link>
          </View>
          {requestsError ? (
            <RetryPanel
              message={requestsError}
              onRetry={retryHome}
              title="Activity needs a refresh"
            />
          ) : null}
          {requestsLoading && requests.length === 0 ? (
            <View style={styles.loading}>
              <ActivityIndicator color={palette.brand} />
            </View>
          ) : null}
          {!requestsLoading && !requestsError && requests.length === 0 ? (
            <View style={styles.deliveryEmpty}>
              <View style={styles.deliveryEmptyArt}><PickupArtwork kind="parcel" size={62} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.deliveryEmptyTitle}>Good things on the way.</Text>
                <Text style={styles.emptyText}>Your offers and delivery updates will live here.</Text>
              </View>
            </View>
          ) : null}
          <View style={styles.requestList}>
            {requests.filter(request => request.id !== nextRequest?.id).slice(0, 2).map((request, index) => (
              <Link
                asChild
                href={{
                  pathname: "/requests/[id]/published",
                  params: { id: request.id },
                }}
                key={request.id}
              >
                <Pressable accessibilityRole="link" style={styles.requestRow}>
                  <View
                    style={[
                      styles.requestIndex,
                      index === 0 ? styles.requestIndexActive : null,
                    ]}
                  >
                    <Text style={styles.requestIndexText}>
                      {String(index + 1).padStart(2, "0")}
                    </Text>
                  </View>
                  <View style={styles.requestBody}>
                    <View style={styles.requestTop}>
                      <Text style={styles.requestStatus}>
                        {requestStateLabels[request.state] ??
                          request.state.replaceAll("_", " ")}
                      </Text>
                      <Text style={styles.requestAmount}>
                        {request.proposed_bounty_cents == null
                          ? "—"
                          : `$${(request.proposed_bounty_cents / 100).toFixed(0)}`}
                      </Text>
                      <Ionicons color={palette.coral} name="arrow-forward-outline" size={24} />
                    </View>
                    <Text style={styles.requestRoute}>
                      {request.pickup_town ?? "Draft"} →{" "}
                      {request.destination_town ?? "Route not set"}
                    </Text>
                    <View style={styles.requestMetaLine}>
                      <Ionicons color={palette.black} name="radio-outline" size={15} />
                      <Text style={styles.requestMetaText}>
                        {request.state === "open"
                          ? "Carrier offers active"
                          : request.state === "completed"
                            ? "Delivery closed"
                            : "Status updated"}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              </Link>
            ))}
          </View>

          {reviewsError ? (
            <RetryPanel
              message={reviewsError}
              onRetry={retryHome}
              title="Reviews unavailable"
            />
          ) : awaitingReview ? (
            <Link
              asChild
              href={{
                pathname: "/reviews/[requestId]",
                params: { requestId: awaitingReview.request_id },
              }}
            >
              <Pressable accessibilityRole="link" style={styles.reviewStrip}>
                <View style={styles.reviewCopy}>
                  <Text style={styles.reviewEyebrow}>Review due</Text>
                  <Text style={styles.reviewTitle}>
                    Rate {awaitingReview.counterpart_name}
                  </Text>
                  <Text style={styles.reviewMeta}>
                    {awaitingReview.item_name ?? "Completed delivery"}
                  </Text>
                </View>
                <Ionicons color={palette.brand} name="arrow-forward-outline" size={26} />
              </Pressable>
            </Link>
          ) : null}

          <EarnInvitation canEarn={showCarrierMode} />

          {section === "carriers" ? <Disclosure title="Carrier routes" summary="Browse planned routes" defaultOpen key={section}>
          <View style={styles.carrierHeader}>
            <Text style={styles.carrierHeaderTitle}>Carriers nearby</Text>
            <Text style={styles.carrierHeaderMeta}>Upcoming journeys</Text>
          </View>
          {nearbyTripsError ? (
            <RetryPanel
              message={nearbyTripsError}
              onRetry={retryHome}
              title="Live routes unavailable"
            />
          ) : null}
          {nearbyTripsLoading && nearbyTrips.length === 0 ? (
            <View style={styles.loading}>
              <ActivityIndicator color={palette.brand} />
            </View>
          ) : null}
          {nearbyTrips.map((trip) => (
            <CarrierSignal key={trip.trip_id} trip={trip} />
          ))}
          {!nearbyTripsLoading && !nearbyTripsError && nearbyTrips.length === 0 ? (
            <View style={styles.emptyPanel}>
              <Text style={styles.emptyTitle}>No upcoming runs</Text>
              <Text style={styles.emptyText}>
                New carrier routes will appear here as they are planned.
              </Text>
            </View>
          ) : null}

          </Disclosure> : null}

        </ScrollView>

      </View>
    </EdgeToEdgeSafeArea>
  );
}

function RetryPanel({
  message,
  onRetry,
  title,
}: {
  message: string;
  onRetry: () => void;
  title: string;
}) {
  return (
    <View accessibilityRole="alert" style={styles.retryPanel}>
      <View style={styles.retryCopy}>
        <Text style={styles.retryTitle}>{title}</Text>
        <Text style={styles.retryMessage}>{message}</Text>
      </View>
      <Pressable
        accessibilityLabel={`Retry ${title.toLowerCase()}`}
        accessibilityRole="button"
        onPress={onRetry}
        style={styles.retryAction}
      >
        <Text style={styles.retryActionText}>Retry</Text>
      </Pressable>
    </View>
  );
}

function CarrierSignal({ trip }: { trip: NearbyCarrierTrip }) {
  const departure = new Intl.DateTimeFormat("en-AU", {
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    month: "short",
  }).format(new Date(trip.departure_window_start));

  return (
    <Link
      asChild
      href={{
        pathname: "/requests/new",
        params: {
          destinationPostcode: trip.destination_postcode,
          destinationTown: trip.destination_town,
          pickupPostcode: trip.origin_postcode,
          pickupTown: trip.origin_town,
        },
      }}
    >
      <Pressable
        accessibilityLabel={`Post a delivery for ${trip.carrier_name}'s run`}
        accessibilityRole="link"
        style={styles.carrierSignal}
      >
        <View style={styles.carrierMark}>
          <Ionicons color={palette.brand} name="car-sport-outline" size={21} />
        </View>
        <View style={styles.carrierCopy}>
          <Text style={styles.carrierRoute}>
            {trip.origin_town} → {trip.destination_town}
          </Text>
          <Text style={styles.carrierDetail}>
            {departure} · {trip.carrier_name} ·{" "}
            {trip.carrier_rating == null
              ? "New"
              : `${Number(trip.carrier_rating).toFixed(1)} / 5`}
          </Text>
          {trip.carrier_is_power_carrier || trip.carrier_is_verified ? (
            <Text style={styles.carrierTrust}>
              {[
                trip.carrier_is_power_carrier ? "Power carrier" : null,
                trip.carrier_is_verified ? "Verified" : null,
                `${trip.carrier_completed_deliveries} deliveries`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          ) : null}
          {trip.carrier_focus_tags?.length ? (
            <Text style={styles.carrierFocus}>
              Focus: {trip.carrier_focus_tags
                .map((focus) =>
                  focus === "tradie"
                    ? "Tradie & bulky goods"
                    : focus === "business"
                      ? "Business runs"
                      : focus === "local"
                        ? "Local & community"
                        : "Flexible",
                )
                .join(" · ")}
            </Text>
          ) : null}
        </View>
        <View style={styles.carrierPriceBlock}>
          <Text style={styles.carrierPrice}>
            ${(trip.suggested_bounty_cents / 100).toFixed(0)}
          </Text>
          <Ionicons color={palette.coral} name="arrow-forward-outline" size={20} />
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    maxWidth: 480,
    width: "100%",
  },
  carrierTrust: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.7,
    marginTop: 4,
  },
  carrierFocus: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 3,
  },
  page: { paddingBottom: 86 },
  hero: {
    backgroundColor: palette.canvas,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 0,
  },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  brand: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 31,
    letterSpacing: -1.5,
  },
  deliveryEmpty: { marginHorizontal: 20, flexDirection: "row", gap: 14, padding: 16, alignItems: "center", backgroundColor: palette.surface, borderRadius: 20 },
  deliveryEmptyArt: { width: 62, height: 66, backgroundColor: "#FFF0D9", borderRadius: 16, justifyContent: "center", alignItems: "center" },
  deliveryEmptyTitle: { fontFamily: "Inter_700Bold", fontSize: 17, color: palette.ink, letterSpacing: -0.3 },
  modeGroup: { alignItems: "center", flexDirection: "row", gap: 12 },
  modeLabel: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    overflow: "hidden",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  scanMark: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  queueIdentity: { alignItems: "center", flexDirection: "row", gap: 8, marginTop: 22 },
  queueLabel: {
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  queueNumber: {
    color: palette.muted,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.4,
  },
  heroTitle: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 34,
    letterSpacing: -1.2,
    lineHeight: 39,
    marginTop: 12,
  },
  heroSubtitle: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 12,
  },
  postAction: {
    alignItems: "center",
    alignSelf: "stretch",
    backgroundColor: palette.ink,
    borderRadius: 18,
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
    marginTop: 22,
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 10,
  },
  postActionText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
  },
  nextDelivery: { flexDirection: "row", alignItems: "center", gap: 12, padding: 18, backgroundColor: palette.brandSoft, borderRadius: 18, marginBottom: 12 },
  nextDeliveryRoute: { fontFamily: "Inter_700Bold", fontSize: 18, color: palette.ink },
  postActionIcon: {
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  reviewStrip: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 20,
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: 16,
    minHeight: 96,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  reviewCopy: { flex: 1 },
  reviewEyebrow: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
  },
  reviewTitle: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 20,
    marginTop: 3,
  },
  reviewMeta: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    marginTop: 3,
  },
  requestHeader: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 62,
    paddingHorizontal: 20,
  },
  requestHeaderTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  requestHeaderMeta: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  loading: { padding: 30 },
  retryPanel: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
    marginHorizontal: 16,
    padding: 16,
  },
  retryCopy: { flex: 1 },
  retryTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  retryMessage: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  retryAction: {
    backgroundColor: palette.ink,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  retryActionText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  emptyPanel: { backgroundColor: palette.surface, borderRadius: 20, marginHorizontal: 16, padding: 24 },
  emptyTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
  },
  emptyText: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    marginTop: 6,
  },
  requestList: { gap: 12, paddingHorizontal: 16 },
  requestRow: {
    backgroundColor: palette.surface,
    borderBottomColor: palette.outline,
    borderBottomWidth: 0,
    borderRadius: 20,
    flexDirection: "row",
    minHeight: 116,
    overflow: "hidden",
  },
  requestIndex: {
    alignItems: "center",
    borderRightColor: palette.outline,
    borderRightWidth: 0,
    justifyContent: "center",
    width: 58,
  },
  requestIndexActive: { backgroundColor: palette.brandSoft },
  requestIndexText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  requestBody: { flex: 1, padding: 12 },
  requestTop: { alignItems: "center", flexDirection: "row", gap: 8 },
  requestStatus: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  requestAmount: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 23,
  },
  requestRoute: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    marginTop: 8,
  },
  requestMetaLine: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 10,
  },
  requestMetaText: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  carrierHeader: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 78,
    paddingHorizontal: 20,
  },
  carrierHeaderTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  carrierHeaderMeta: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  carrierSignal: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    backgroundColor: palette.surface,
    borderBottomWidth: 0,
    borderRadius: 20,
    flexDirection: "row",
    gap: 12,
    marginBottom: 10,
    marginHorizontal: 16,
    minHeight: 84,
    paddingHorizontal: 14,
  },
  carrierMark: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 14,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  carrierCopy: { flex: 1 },
  carrierRoute: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
  carrierDetail: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    marginTop: 2,
  },
  carrierPrice: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 23,
  },
  carrierPriceBlock: { alignItems: "center", flexDirection: "row", gap: 5 },
  signOutAction: { alignItems: "center", minHeight: 60, justifyContent: "center" },
  signOutText: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    paddingVertical: 14,
  },
  dock: {
    backgroundColor: palette.surface,
    borderTopColor: palette.outline,
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    flexDirection: "row",
    height: 74,
    left: 0,
    position: "absolute",
    right: 0,
  },
  dockItem: {
    flex: 1,
  },
  dockItemContent: {
    alignItems: "center",
    gap: 3,
    height: 52,
    justifyContent: "center",
  },
  dockItemActive: { backgroundColor: palette.surface },
  dockLabel: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
  },
  dockLabelActive: { color: palette.ink, fontFamily: "Inter_400Regular" },
});
