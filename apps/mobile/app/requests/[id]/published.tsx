import { Ionicons } from "@expo/vector-icons";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  listRequestOffers,
  selectRequestOffer,
} from "../../../lib/marketplace";
import {
  completeDevelopmentPayment,
  getCurrentDeliveryLocation,
  subscribeToDeliveryLocation,
} from "../../../lib/deliveries";
import type { DeliveryLocation } from "../../../lib/deliveries";
import { RouteMap } from "../../../components/RouteMap";
import {
  paymentProvider,
  startStripeCheckout,
  syncStripeCheckout,
} from "../../../lib/payments";
import { getOwnedRequest } from "../../../lib/requests";
import { listReviewableDeliveries } from "../../../lib/reviews";
import type { ReviewableDelivery } from "../../../lib/reviews";
import { palette, radius, space } from "../../../lib/theme";

type OwnedRequest = Awaited<ReturnType<typeof getOwnedRequest>>;
type RequestOffer = Awaited<ReturnType<typeof listRequestOffers>>[number];

const stateCopy: Record<string, { label: string; title: string; subtitle: string }> = {
  draft: {
    label: "Draft",
    title: "Delivery details",
    subtitle: "This request has not been published to carriers yet.",
  },
  open: {
    label: "Open for offers",
    title: "Your request is open",
    subtitle: "Verified carriers can now make offers.",
  },
  offer_selected: {
    label: "Carrier selected",
    title: "You’ve chosen a carrier",
    subtitle: "Protected payment is the next step.",
  },
  payment_required: {
    label: "Payment processing",
    title: "Protected payment",
    subtitle: "Your payment is being confirmed before handoff details unlock.",
  },
  accepted: {
    label: "Payment protected",
    title: "Delivery workspace ready",
    subtitle: "Tracking begins after pickup is verified.",
  },
  ready_for_pickup: {
    label: "Ready for pickup",
    title: "The run is underway",
    subtitle: "Follow the handoff and message your carrier from the workspace.",
  },
  collected: {
    label: "Collected",
    title: "Your delivery was collected",
    subtitle: "The carrier can now begin location sharing for the active run.",
  },
  in_transit: {
    label: "In transit",
    title: "Your delivery is moving",
    subtitle: "The live carrier position and ETA appear below.",
  },
  arriving: {
    label: "Arriving",
    title: "The carrier is approaching",
    subtitle: "Have the single-use delivery code ready for the handoff.",
  },
  delivered_pending_confirmation: {
    label: "Confirm delivery",
    title: "The handoff is verified",
    subtitle: "Confirm receipt to release the carrier earning.",
  },
  disputed: {
    label: "Disputed",
    title: "Payment release is paused",
    subtitle: "The delivery workspace preserves the timeline and messages.",
  },
  completed: {
    label: "Delivered",
    title: "Delivery complete",
    subtitle: "Close the loop with a quick, fair review.",
  },
  cancelled: {
    label: "Cancelled",
    title: "Delivery cancelled",
    subtitle: "Live tracking is not active for this request.",
  },
};

function offerDifferenceLabel(offerCents: number, jobValueCents: number) {
  if (jobValueCents <= 0 || offerCents === jobValueCents) {
    return "MATCHES JOB VALUE";
  }
  const percentage = (
    (Math.abs(offerCents - jobValueCents) / jobValueCents) *
    100
  ).toFixed(1);
  return `${percentage}% ${offerCents > jobValueCents ? "OVER" : "UNDER"} JOB VALUE`;
}

export default function PublishedRequestScreen() {
  const router = useRouter();
  const { id, payment, routeResolution } = useLocalSearchParams<{
    id: string;
    payment?: "cancelled" | "success";
    routeResolution?: "ready" | "unavailable";
  }>();
  const [request, setRequest] = useState<OwnedRequest | null>(null);
  const [offers, setOffers] = useState<RequestOffer[]>([]);
  const [reviewable, setReviewable] = useState<ReviewableDelivery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [selectingOfferId, setSelectingOfferId] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [liveLocation, setLiveLocation] = useState<DeliveryLocation | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const [
        nextRequest,
        nextOffers,
        reviewableDeliveries,
        nextLocation,
      ] = await Promise.all([
        getOwnedRequest(id),
        listRequestOffers(id),
        listReviewableDeliveries(),
        getCurrentDeliveryLocation(id),
      ]);
      setRequest(nextRequest);
      setOffers(nextOffers);
      setLiveLocation(nextLocation);
      setReviewable(
        reviewableDeliveries.find((delivery) => delivery.request_id === id) ??
          null,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load request");
    }
  }, [id]);

  const refreshRequest = useCallback(async () => {
    if (!id) return null;
    const nextRequest = await getOwnedRequest(id);
    setRequest(nextRequest);
    return nextRequest;
  }, [id]);

  const refreshRequestAndOffers = useCallback(async () => {
    if (!id) return;
    const [nextRequest, nextOffers] = await Promise.all([
      getOwnedRequest(id),
      listRequestOffers(id),
    ]);
    setRequest(nextRequest);
    setOffers(nextOffers);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load();
      if (id && paymentProvider === "stripe") {
        void syncStripeCheckout(id)
          .then(() => {
            if (active) return refreshRequest();
            return null;
          })
          .catch(() => {
            // The visible checkout action reports provider errors. Focus-time
            // reconciliation stays quiet so a cancelled checkout remains usable.
          });
      }
      return () => {
        active = false;
      };
    }, [id, load, refreshRequest]),
  );

  useEffect(() => {
    if (!id) return;
    return subscribeToDeliveryLocation(id, setLiveLocation);
  }, [id]);

  async function chooseOffer(offerId: string) {
    if (!id) return;
    setSelectingOfferId(offerId);
    setError(null);
    try {
      await selectRequestOffer(id, offerId);
      await refreshRequestAndOffers();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not select offer");
    } finally {
      setSelectingOfferId(null);
    }
  }

  async function payDevelopmentAdapter() {
    if (!id) return;
    setPaying(true);
    setPaymentError(null);
    try {
      await completeDevelopmentPayment(id);
      await refreshRequest();
    } catch (caught) {
      setPaymentError(
        caught instanceof Error
          ? caught.message
          : "Could not authorise protected payment",
      );
    } finally {
      setPaying(false);
    }
  }

  async function payWithStripe() {
    if (!id) return;
    setPaying(true);
    setPaymentError(null);
    try {
      const result = await startStripeCheckout(id);
      if (result.status === "paid") {
        await refreshRequest();
        return;
      }
      if (!result.checkoutUrl) {
        throw new Error("Stripe Checkout URL was not returned");
      }
      await Linking.openURL(result.checkoutUrl);
    } catch (caught) {
      setPaymentError(
        caught instanceof Error
          ? caught.message
          : "Could not start secure checkout",
      );
    } finally {
      setPaying(false);
    }
  }

  const copy = request
    ? stateCopy[request.state] ?? {
        label: request.state.replaceAll("_", " "),
        title: "Delivery details",
        subtitle: "Track the latest status here.",
      }
    : null;
  const routeGeometryValue = request?.delivery_route_geometry;
  const routeGeometry = Array.isArray(routeGeometryValue)
    ? routeGeometryValue[0] ?? null
    : routeGeometryValue ?? null;
  const liveTrackingActive = Boolean(
    request && ["in_transit", "arriving"].includes(request.state),
  );
  const visibleLiveLocation = liveTrackingActive ? liveLocation : null;
  const trackingStatus = useMemo(() => {
    if (!request) return null;
    if (liveTrackingActive && visibleLiveLocation) {
      return {
        detail:
          visibleLiveLocation.eta_minutes == null
            ? "The carrier position will update automatically."
            : `${visibleLiveLocation.eta_minutes} min estimated arrival · updates automatically`,
        icon: "radio" as const,
        label: "LIVE GPS",
        title: "Carrier location is live",
        tone: "live" as const,
      };
    }
    if (liveTrackingActive) {
      return {
        detail: "The carrier has not shared a current position yet. This map will update automatically when they do.",
        icon: "location-outline" as const,
        label: "WAITING FOR GPS",
        title: "Planned route shown",
        tone: "waiting" as const,
      };
    }
    if (["completed", "delivered_pending_confirmation", "disputed"].includes(request.state)) {
      return {
        detail: "Live location sharing has ended. The completed delivery route remains available here.",
        icon: "checkmark-circle-outline" as const,
        label: "TRACKING ENDED",
        title: "Delivery route",
        tone: "complete" as const,
      };
    }
    if (["accepted", "ready_for_pickup", "collected"].includes(request.state)) {
      return {
        detail: "Live GPS begins after pickup is verified and the carrier starts the delivery run.",
        icon: "time-outline" as const,
        label: "GPS STARTS AFTER PICKUP",
        title: "Planned route",
        tone: "waiting" as const,
      };
    }
    return {
      detail: "Live GPS becomes available after you choose a carrier, protect payment and the pickup is verified.",
      icon: "map-outline" as const,
      label: "PLANNED ROUTE",
      title: "No live carrier yet",
      tone: "planned" as const,
    };
  }, [liveTrackingActive, request, visibleLiveLocation]);
  const routeMapUrl = request
    ? `https://maps.google.com/maps?saddr=${encodeURIComponent(`${request.pickup_town}, Australia`)}` +
      `&daddr=${encodeURIComponent(`${request.destination_town}, Australia`)}&dirflg=d&output=embed`
    : "";

  return (
    <View style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        {!request && !error ? <ActivityIndicator color={palette.brand} /> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {request && copy ? (
          <>
            <View style={styles.hero}>
              <View style={styles.heroTop}>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => router.replace("/")}
                  style={styles.backAction}
                >
                  <Ionicons color={palette.ink} name="arrow-back-outline" size={21} />
                  <Text style={styles.backActionText}>HOME</Text>
                </Pressable>
                <Text style={styles.brand}>ONYA</Text>
              </View>
              <Text style={styles.heroStatus}>{copy.label}</Text>
              <Text style={styles.title}>{copy.title}</Text>
              <Text style={styles.subtitle}>{copy.subtitle}</Text>
            </View>

            <View style={styles.receipt}>
              <View style={styles.receiptLabelRow}>
                <Text style={styles.receiptLabel}>DELIVERY DETAILS</Text>
                <Text style={styles.reference}>
                  REF {request.id.slice(0, 8).toUpperCase()}
                </Text>
              </View>
              <Text style={styles.item}>
                {request.delivery_items?.[0]?.name ?? "Delivery request"}
              </Text>
              <View style={styles.routeBoard}>
                <View style={styles.routeStop}>
                  <View style={styles.routeOriginDot} />
                  <Text style={styles.routeTown}>{request.pickup_town}</Text>
                  <Text style={styles.routeRole}>PICKUP</Text>
                </View>
                <Ionicons color={palette.subtle} name="arrow-forward" size={25} />
                <View style={[styles.routeStop, styles.routeStopEnd]}>
                  <View style={styles.routeDestinationDot} />
                  <Text style={styles.routeTown}>{request.destination_town}</Text>
                  <Text style={styles.routeRole}>DELIVERY</Text>
                </View>
              </View>
              <View style={styles.jobValueRow}>
                <Text style={styles.jobValueLabel}>YOUR LISTED JOB VALUE</Text>
                <Text style={styles.bounty}>
                  ${((request.proposed_bounty_cents ?? 0) / 100).toFixed(0)} AUD
                </Text>
              </View>
            </View>

            {trackingStatus ? (
              <View style={styles.trackingPanel}>
                <View style={styles.trackingHeading}>
                  <View style={styles.trackingHeadingCopy}>
                    <View
                      accessibilityLiveRegion="polite"
                      style={styles.trackingLabelRow}
                    >
                      <View
                        style={[
                          styles.trackingDot,
                          trackingStatus.tone === "live" && styles.trackingDotLive,
                        ]}
                      />
                      <Text
                        style={[
                          styles.trackingLabel,
                          trackingStatus.tone === "live" && styles.trackingLabelLive,
                        ]}
                      >
                        {trackingStatus.label}
                      </Text>
                    </View>
                    <Text style={styles.trackingTitle}>{trackingStatus.title}</Text>
                  </View>
                  <View style={styles.trackingIcon}>
                    <Ionicons
                      color={
                        trackingStatus.tone === "live"
                          ? palette.success
                          : palette.ink
                      }
                      name={trackingStatus.icon}
                      size={22}
                    />
                  </View>
                </View>

                <View style={styles.mapFrame}>
                  <RouteMap
                    currentLocation={
                      visibleLiveLocation
                        ? {
                            latitude: visibleLiveLocation.latitude,
                            longitude: visibleLiveLocation.longitude,
                          }
                        : null
                    }
                    destinationLabel={`${request.destination_town} delivery`}
                    geometry={routeGeometry}
                    onLoad={() => undefined}
                    originLabel={`${request.pickup_town} pickup`}
                    title={
                      liveTrackingActive
                        ? "Live carrier location and delivery route"
                        : "Planned delivery route"
                    }
                    tone="calm"
                    url={routeMapUrl}
                  />
                </View>

                <View style={styles.trackingDetailRow}>
                  <Ionicons
                    color={palette.muted}
                    name="information-circle-outline"
                    size={18}
                  />
                  <Text style={styles.trackingDetail}>{trackingStatus.detail}</Text>
                </View>
              </View>
            ) : null}

            <View
              style={[
                styles.routeIntelligence,
                routeGeometry?.resolution_status === "ready" &&
                  styles.routeIntelligenceReady,
              ]}
            >
              <View style={styles.routeIntelligenceIcon}>
                <Ionicons
                  color={palette.white}
                  name={
                    routeGeometry?.resolution_status === "ready"
                      ? "navigate"
                      : routeGeometry?.resolution_status === "failed" ||
                          routeResolution === "unavailable"
                        ? "alert-circle-outline"
                        : "lock-closed-outline"
                  }
                  size={23}
                />
              </View>
              <View style={styles.routeIntelligenceCopy}>
                <Text style={styles.routeIntelligenceKicker}>
                  {routeGeometry?.resolution_status === "ready"
                    ? "EXACT ROAD ROUTE READY"
                    : routeGeometry?.resolution_status === "failed" ||
                        routeResolution === "unavailable"
                      ? "ROUTE PROVIDER NEEDS ATTENTION"
                      : "PRIVATE ADDRESSES SECURED"}
                </Text>
                <Text style={styles.routeIntelligenceTitle}>
                  {routeGeometry?.resolution_status === "ready" &&
                  routeGeometry.distance_meters != null &&
                  routeGeometry.duration_seconds != null
                    ? `${(routeGeometry.distance_meters / 1000).toFixed(1)} KM · ${Math.max(1, Math.round(routeGeometry.duration_seconds / 60))} MIN DRIVE`
                    : "Route details are protected"}
                </Text>
                <Text style={styles.routeIntelligenceText}>
                  {routeGeometry?.resolution_status === "ready"
                    ? "Google road distance is stored privately for dispatch and the assigned carrier."
                    : "Exact addresses are saved. ONYA will use regional routing until provider-backed directions are available."}
                </Text>
              </View>
            </View>

            {payment === "cancelled" && request.state === "offer_selected" ? (
              <View style={styles.paymentNotice}>
                <Ionicons color={palette.black} name="information-circle-outline" size={20} />
                <Text style={styles.paymentNoticeText}>
                  Checkout was cancelled. Your carrier is still selected and no
                  payment was authorised.
                </Text>
              </View>
            ) : null}

            {request.state === "offer_selected" ? (
              <View style={styles.paymentPanel}>
                <View style={styles.paymentHeading}>
                  <Ionicons
                    color={palette.brand}
                    name="shield-checkmark-outline"
                    size={28}
                  />
                  <View style={styles.paymentCopy}>
                    <Text style={styles.paymentTitle}>PROTECTED PAYMENT</Text>
                    <Text style={styles.paymentHelp}>
                      {paymentProvider === "stripe"
                        ? "Stripe-hosted test checkout. ONYA never sees or stores your card details, and no live money is charged."
                        : "Uses ONYA’s clearly labelled development adapter. No card details or live charge are involved."}
                    </Text>
                  </View>
                </View>
                <View style={styles.paymentTotal}>
                  <Text style={styles.paymentTotalLabel}>TOTAL</Text>
                  <Text style={styles.paymentTotalValue}>
                    $
                    {(
                      (offers.find((offer) => offer.offer_state === "accepted")
                        ?.amount_cents ??
                        request.proposed_bounty_cents ??
                        0) / 100
                    ).toFixed(2)}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={paying}
                  onPress={() =>
                    void (paymentProvider === "stripe"
                      ? payWithStripe()
                      : payDevelopmentAdapter())
                  }
                  style={[styles.payAction, paying && styles.actionMuted]}
                >
                  {paying ? (
                    <ActivityIndicator color={palette.black} />
                  ) : (
                    <>
                      <Text style={styles.payActionText}>
                        {paymentProvider === "stripe"
                          ? "OPEN STRIPE TEST CHECKOUT"
                          : "AUTHORISE DEMO PAYMENT"}
                      </Text>
                      <Ionicons
                        color={palette.black}
                        name="arrow-forward-outline"
                        size={24}
                      />
                    </>
                  )}
                </Pressable>
                {paymentError ? (
                  <View style={styles.paymentError}>
                    <Ionicons
                      color={palette.white}
                      name="alert-circle-outline"
                      size={20}
                    />
                    <Text style={styles.paymentErrorText}>{paymentError}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {[
              "accepted",
              "ready_for_pickup",
              "collected",
              "in_transit",
              "arriving",
              "delivered_pending_confirmation",
              "completed",
              "disputed",
            ].includes(request.state) ? (
              <Link
                asChild
                href={{
                  pathname: "/deliveries/[id]",
                  params: { id: request.id },
                }}
              >
                <Pressable accessibilityRole="link" style={styles.workspaceAction}>
                  <Text style={styles.workspaceActionText}>
                    OPEN DELIVERY WORKSPACE
                  </Text>
                  <Ionicons
                    color={palette.white}
                    name="arrow-forward-outline"
                    size={24}
                  />
                </Pressable>
              </Link>
            ) : null}

            {reviewable && !reviewable.my_review_id ? (
              <Link
                href={{
                  pathname: "/reviews/[requestId]",
                  params: { requestId: reviewable.request_id },
                }}
                style={styles.reviewAction}
              >
                Rate {reviewable.counterpart_name} →
              </Link>
            ) : null}
            {reviewable?.my_review_state === "pending" ? (
              <View style={styles.pendingReview}>
                <Text style={styles.pendingReviewTitle}>Your review is saved</Text>
                <Text style={styles.pendingReviewText}>
                  It stays private until {reviewable.counterpart_name} submits
                  theirs.
                </Text>
              </View>
            ) : null}

            {request.state !== "completed" ? (
              <>
                <View style={styles.sectionHeading}>
                  <View>
                    <Text style={styles.sectionEyebrow}>
                      {offers.length === 0 ? "MARKETPLACE OPEN" : "READY TO COMPARE"}
                    </Text>
                    <Text style={styles.offersTitle}>
                      {offers.length === 0 ? "Waiting for offers" : "Carrier offers"}
                    </Text>
                  </View>
                  {offers.length > 0 ? (
                    <View style={styles.countPill}>
                      <Text style={styles.countPillText}>{offers.length}</Text>
                    </View>
                  ) : null}
                </View>
                {offers.map((offer) => (
                  <View key={offer.offer_id} style={styles.offerPanel}>
                    <View style={styles.offerComparison}>
                      <View>
                        <Text style={styles.comparisonLabel}>JOB VALUE</Text>
                        <Text style={styles.comparisonJobValue}>
                          ${((request.proposed_bounty_cents ?? 0) / 100).toFixed(0)}
                        </Text>
                      </View>
                      <Ionicons color={palette.white} name="arrow-forward" size={24} />
                      <View style={styles.comparisonOffer}>
                        <Text style={styles.comparisonLabel}>CARRIER OFFER</Text>
                        <Text style={styles.comparisonOfferValue}>
                          ${(offer.amount_cents / 100).toFixed(0)}
                        </Text>
                        <Text style={styles.comparisonDelta}>
                          {offerDifferenceLabel(
                            offer.amount_cents,
                            request.proposed_bounty_cents ?? 0,
                          )}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.offerHeading}>
                      <View style={styles.carrierIdentity}>
                        <View style={styles.avatar}>
                          <Text style={styles.avatarText}>
                            {offer.carrier_name.slice(0, 1)}
                          </Text>
                        </View>
                        <View>
                          <Text style={styles.carrierName}>{offer.carrier_name}</Text>
                          <Text style={styles.offerMeta}>
                            {offer.vehicle_type?.split("_").join(" ")}
                            {offer.refrigerated ? " · Chilled" : ""}
                          </Text>
                        </View>
                      </View>
                      <View style={styles.routeFitBadge}>
                        <Ionicons color={palette.black} name="navigate" size={13} />
                        <Text style={styles.routeFitBadgeText}>ROUTE FIT</Text>
                      </View>
                    </View>
                    <View style={styles.ratingRow}>
                      <Text style={styles.offerRating}>
                        {offer.carrier_rating == null
                          ? "New carrier"
                          : Number(offer.carrier_rating).toFixed(1)}
                      </Text>
                      {offer.carrier_rating != null ? (
                        <Text style={styles.reviewCount}>
                          {offer.carrier_review_count}{" "}
                          {offer.carrier_review_count === 1 ? "review" : "reviews"}
                        </Text>
                      ) : null}
                    </View>
                    {offer.carrier_earned_badges.length > 0 ? (
                      <View style={styles.trustBadges}>
                        {offer.carrier_earned_badges.map((badge) => (
                          <View key={badge} style={styles.trustBadge}>
                            <Ionicons
                              color={palette.white}
                              name={
                                badge === "power_carrier"
                                  ? "flash"
                                  : badge === "cold_chain_verified"
                                    ? "snow-outline"
                                    : "shield-checkmark-outline"
                              }
                              size={13}
                            />
                            <Text style={styles.trustBadgeText}>
                              {badge.replaceAll("_", " ").toUpperCase()}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    <Text style={styles.deliveryRecord}>
                      {offer.carrier_completed_deliveries} DELIVERIES ·{" "}
                      {(Number(offer.carrier_completion_rate) * 100).toFixed(0)}%
                      COMPLETION
                    </Text>
                    {offer.carrier_latest_review ? (
                      <Text style={styles.reviewQuote}>
                        “{offer.carrier_latest_review}”
                      </Text>
                    ) : null}
                    {offer.message ? (
                      <Text style={styles.offerMessage}>{offer.message}</Text>
                    ) : null}
                    {offer.offer_state === "accepted" ? (
                      <View style={styles.selectedLabel}>
                        <Ionicons color={palette.brandDark} name="checkmark-outline" size={18} />
                        <Text style={styles.selectedLabelText}>Selected carrier</Text>
                      </View>
                    ) : request.state === "open" && offer.offer_state === "pending" ? (
                      <Pressable
                        accessibilityRole="button"
                        disabled={Boolean(selectingOfferId)}
                        onPress={() => void chooseOffer(offer.offer_id)}
                        style={styles.selectAction}
                      >
                        {selectingOfferId === offer.offer_id ? (
                          <ActivityIndicator color={palette.brandDark} />
                        ) : (
                          <Text style={styles.selectActionText}>Choose this carrier</Text>
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                ))}
              </>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 560,
    paddingBottom: 48,
    width: "100%",
  },
  heroTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  backAction: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 44,
    paddingRight: space.md,
  },
  backActionText: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    letterSpacing: 1,
  },
  hero: {
    backgroundColor: palette.canvas,
    paddingBottom: 30,
    paddingHorizontal: 22,
    paddingTop: 0,
  },
  brand: {
    color: palette.ink,
    fontSize: 25,
    fontFamily: "Inter_800ExtraBold",
    letterSpacing: 1.1,
  },
  heroStatus: {
    alignSelf: "flex-start",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    color: palette.brand,
    fontSize: 12,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.8,
    marginTop: 34,
    overflow: "hidden",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  title: {
    color: palette.ink,
    fontSize: 38,
    fontFamily: "Inter_800ExtraBold",
    letterSpacing: -0.8,
    lineHeight: 46,
    marginTop: 12,
  },
  subtitle: {
    color: palette.muted,
    fontSize: 15,
    lineHeight: 22,
    marginTop: space.sm,
  },
  receipt: {
    backgroundColor: palette.surface,
    borderRadius: 24,
    marginHorizontal: 16,
    padding: 22,
  },
  trackingPanel: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    marginHorizontal: 16,
    marginTop: 16,
    overflow: "hidden",
  },
  trackingHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 16,
  },
  trackingHeadingCopy: { flex: 1, paddingRight: 12 },
  trackingLabelRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
  },
  trackingDot: {
    backgroundColor: palette.muted,
    borderRadius: radius.pill,
    height: 8,
    width: 8,
  },
  trackingDotLive: { backgroundColor: palette.success },
  trackingLabel: {
    color: palette.muted,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.7,
  },
  trackingLabelLive: { color: palette.success },
  trackingTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    lineHeight: 25,
    marginTop: 4,
  },
  trackingIcon: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    borderRadius: radius.pill,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  mapFrame: {
    backgroundColor: palette.surfaceMuted,
    height: 260,
    position: "relative",
  },
  trackingDetailRow: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  trackingDetail: {
    color: palette.muted,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
  },
  receiptLabelRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  receiptLabel: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 1,
  },
  item: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 26,
    lineHeight: 30,
    marginTop: 14,
  },
  reference: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.7,
    opacity: 0.6,
  },
  routeBoard: {
    alignItems: "center",
    flexDirection: "row",
    marginTop: 22,
  },
  routeStop: { flex: 1 },
  routeStopEnd: { alignItems: "flex-end" },
  routeOriginDot: {
    backgroundColor: palette.brand,
    borderRadius: 999,
    height: 10,
    marginBottom: 6,
    width: 10,
  },
  routeDestinationDot: {
    backgroundColor: palette.ink,
    borderRadius: 999,
    height: 10,
    marginBottom: 6,
    width: 10,
  },
  routeTown: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  routeRole: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
    marginTop: 2,
    opacity: 0.6,
  },
  jobValueRow: {
    alignItems: "flex-end",
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 20,
    paddingTop: 14,
  },
  jobValueLabel: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
  },
  bounty: {
    color: palette.brand,
    fontSize: 27,
    fontFamily: "Inter_800ExtraBold",
  },
  routeIntelligence: {
    alignItems: "flex-start",
    backgroundColor: palette.brandSoft,
    borderRadius: 20,
    flexDirection: "row",
    gap: 13,
    marginHorizontal: 16,
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 18,
  },
  routeIntelligenceReady: { backgroundColor: palette.brandSoft },
  routeIntelligenceIcon: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 14,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  routeIntelligenceCopy: { flex: 1 },
  routeIntelligenceKicker: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.8,
  },
  routeIntelligenceTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    marginTop: 3,
  },
  routeIntelligenceText: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
    opacity: 0.78,
  },
  reviewAction: {
    backgroundColor: palette.accent,
    borderRadius: radius.medium,
    color: palette.brandDark,
    fontSize: 16,
    fontFamily: "Inter_800ExtraBold",
    marginTop: space.lg,
    overflow: "hidden",
    paddingVertical: 16,
    textAlign: "center",
  },
  pendingReview: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    marginTop: space.lg,
    padding: space.lg,
  },
  pendingReviewTitle: { color: palette.brandDark, fontSize: 16, fontFamily: "Inter_800ExtraBold" },
  pendingReviewText: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: space.xs,
  },
  sectionHeading: {
    alignItems: "center",
    backgroundColor: palette.white,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 22,
    paddingHorizontal: 22,
    paddingVertical: 18,
  },
  sectionEyebrow: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.9,
  },
  offersTitle: {
    color: palette.ink,
    fontSize: 25,
    fontFamily: "Inter_800ExtraBold",
  },
  countPill: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    minWidth: 30,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  countPillText: { color: palette.brandDark, fontSize: 13, fontFamily: "Inter_800ExtraBold" },
  offerPanel: {
    backgroundColor: palette.surface,
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    paddingBottom: 20,
    paddingHorizontal: 22,
  },
  offerComparison: {
    alignItems: "center",
    backgroundColor: palette.black,
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: -22,
    marginBottom: 20,
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  comparisonLabel: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.7,
    opacity: 0.65,
  },
  comparisonJobValue: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 27,
    lineHeight: 30,
  },
  comparisonOffer: { alignItems: "flex-end" },
  comparisonOfferValue: {
    color: palette.coral,
    fontFamily: "Inter_700Bold",
    fontSize: 31,
    lineHeight: 34,
  },
  comparisonDelta: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  offerHeading: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: space.md,
    justifyContent: "space-between",
  },
  carrierIdentity: {
    alignItems: "center",
    flexDirection: "row",
    flex: 1,
    gap: space.md,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    height: 40,
    justifyContent: "center",
    width: 40,
  },
  avatarText: { color: palette.brand, fontSize: 16, fontFamily: "Inter_800ExtraBold" },
  carrierName: { color: palette.ink, fontSize: 17, fontFamily: "Inter_800ExtraBold" },
  routeFitBadge: {
    alignItems: "center",
    backgroundColor: palette.coral,
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  routeFitBadgeText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.6,
  },
  offerMeta: {
    color: palette.muted,
    fontSize: 13,
    marginTop: 3,
    textTransform: "capitalize",
  },
  ratingRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: space.sm,
    marginTop: space.md,
  },
  offerRating: { color: palette.brand, fontSize: 14, fontFamily: "Inter_800ExtraBold" },
  reviewCount: { color: palette.muted, fontSize: 13 },
  trustBadges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: space.sm,
  },
  trustBadge: {
    alignItems: "center",
    backgroundColor: palette.brand,
    flexDirection: "row",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  trustBadgeText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.7,
  },
  deliveryRecord: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
    marginTop: space.sm,
  },
  reviewQuote: {
    color: palette.muted,
    fontSize: 14,
    fontStyle: "italic",
    lineHeight: 20,
    marginTop: space.sm,
  },
  offerMessage: {
    color: palette.ink,
    fontSize: 14,
    lineHeight: 21,
    marginTop: space.md,
  },
  selectAction: {
    alignItems: "center",
    backgroundColor: palette.accent,
    borderRadius: 18,
    justifyContent: "center",
    marginTop: space.lg,
    minHeight: 58,
  },
  selectActionText: {
    color: palette.white,
    fontSize: 17,
    fontFamily: "Inter_800ExtraBold",
    letterSpacing: 0.5,
  },
  selectedLabel: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: palette.brandSoft,
    borderRadius: 18,
    flexDirection: "row",
    gap: 5,
    marginTop: space.lg,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  selectedLabelText: { color: palette.brandDark, fontSize: 13, fontFamily: "Inter_800ExtraBold" },
  paymentPanel: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    marginTop: space.lg,
    padding: space.lg,
  },
  paymentNotice: {
    alignItems: "flex-start",
    backgroundColor: palette.accent,
    flexDirection: "row",
    gap: 10,
    marginTop: space.lg,
    padding: space.md,
  },
  paymentNoticeText: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    lineHeight: 19,
  },
  paymentHeading: { alignItems: "flex-start", flexDirection: "row", gap: 12 },
  paymentCopy: { flex: 1 },
  paymentTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
  },
  paymentHelp: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },
  paymentTotal: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 16,
    paddingVertical: 12,
  },
  paymentTotalLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1,
  },
  paymentTotalValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 25,
  },
  payAction: {
    alignItems: "center",
    backgroundColor: palette.coral,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  payActionText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    letterSpacing: 0.7,
  },
  paymentError: {
    alignItems: "flex-start",
    backgroundColor: palette.danger,
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
    padding: 12,
  },
  paymentErrorText: {
    color: palette.white,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    lineHeight: 18,
  },
  workspaceAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.lg,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  workspaceActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.7,
  },
  actionMuted: { opacity: 0.5 },
  error: { color: palette.danger, fontSize: 14, marginTop: space.lg },
});
