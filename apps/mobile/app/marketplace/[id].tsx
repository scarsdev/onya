import { Ionicons } from "@expo/vector-icons";
import { getOfferWindow } from "@onya/shared";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../../components/TransparentPage";
import { Disclosure } from "../../components/Disclosure";
import {
  getMatchingRequest,
  getOwnOfferForRequest,
  getOwnedTrip,
  submitOffer,
} from "../../lib/marketplace";
import type { MatchingRequest } from "../../lib/marketplace";
import { palette, radius, shadow, space, type } from "../../lib/theme";

const colours = {
  background: palette.white,
  border: palette.outline,
  error: palette.danger,
  primary: palette.cobalt,
  surface: palette.brandSoft,
  text: palette.black,
  muted: palette.muted,
} as const;

export default function MarketplaceRequestScreen() {
  const router = useRouter();
  const { id, tripId } = useLocalSearchParams<{
    id?: string;
    tripId?: string;
  }>();
  const [request, setRequest] = useState<MatchingRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasExistingOffer, setHasExistingOffer] = useState(false);
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [offerWindow, setOfferWindow] = useState<{ pickup: Date; delivery: Date } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRequest = useCallback(async () => {
    if (!id || !tripId) {
      setRequest(null);
      setLoadError("This job link is incomplete.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      const [match, existingOffer, trip] = await Promise.all([
        getMatchingRequest(tripId, id),
        getOwnOfferForRequest(id),
        getOwnedTrip(tripId),
      ]);
      setRequest(match);
      if (match && trip) {
        setOfferWindow(getOfferWindow({
          departureStart: trip.departure_window_start,
          expectedArrival: trip.expected_arrival_at,
          earliestPickup: match.earliest_pickup_at,
          deliveryDeadline: match.delivery_deadline_at,
        }));
      } else {
        setOfferWindow(null);
      }
      setHasExistingOffer(false);
      setMessage(existingOffer?.message ?? "");
      setAmount("");
      if (match) {
        if (existingOffer && existingOffer.state !== "accepted") {
          setHasExistingOffer(true);
          setAmount((existingOffer.amount_cents / 100).toFixed(2));
          if (existingOffer.message) setMessage(existingOffer.message);
        } else if (match.proposed_bounty_cents) {
          setAmount((match.proposed_bounty_cents / 100).toFixed(2));
        }
      }
    } catch (caught) {
      console.error("Unable to load marketplace request", caught);
      setLoadError(
        "We couldn't refresh this job. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [id, tripId]);

  useEffect(() => {
    void loadRequest();
  }, [loadRequest]);

  async function makeOffer() {
    if (!id || !tripId || !offerWindow || !validAmount || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await submitOffer({
        requestId: id,
        tripId,
        amountCents: Math.round(Number(amount) * 100),
        message,
        estimatedPickupAt: offerWindow.pickup,
        estimatedDeliveryAt: offerWindow.delivery,
      });
      setSubmitted(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send offer");
    } finally {
      setSubmitting(false);
    }
  }

  const validAmount = Number.isFinite(Number(amount)) && Number(amount) >= 10;

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        {loading && !request ? (
          <View style={styles.loadingState}>
            <ActivityIndicator color={colours.primary} size="large" />
            <Text style={styles.loadingText}>Loading job details</Text>
          </View>
        ) : null}
        {!loading && loadError ? (
          <UnavailableState
            message={loadError}
            onBack={() =>
              router.replace({
                pathname: "/",
                params: { mode: "carrier", tab: "signals" },
              })
            }
            onRetry={id && tripId ? () => void loadRequest() : undefined}
            title="Job unavailable"
          />
        ) : null}
        {!loading && !loadError && !request ? (
          <UnavailableState
            message="It may have been accepted, withdrawn, or no longer match this run."
            onBack={() =>
              router.replace({
                pathname: "/",
                params: { mode: "carrier", tab: "signals" },
              })
            }
            onRetry={() => void loadRequest()}
            title="This job is no longer available"
          />
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {request ? (
          <>
            <View style={styles.hero}>
              <View style={styles.heroTop}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.back()}
                  style={styles.backAction}
                >
                  <Ionicons color={palette.ink} name="arrow-back-outline" size={21} />
                  <Text style={styles.back}>Back</Text>
                </Pressable>
                <View style={styles.liveSignal}>
                  <Ionicons color={palette.brand} name="radio" size={13} />
                  <Text style={styles.liveSignalText}>Live job</Text>
                </View>
              </View>
              <Text style={styles.title}>{request.item_name}</Text>
              <View style={styles.routeTrack}>
                <View style={styles.routePoint}>
                  <View style={styles.routeDot} />
                  <Text style={styles.routeTown}>{request.pickup_town}</Text>
                  <Text style={styles.routeRole}>PICKUP</Text>
                </View>
                <View style={styles.routeLine}>
                  <Ionicons color={palette.subtle} name="arrow-forward" size={20} />
                </View>
                <View style={[styles.routePoint, styles.routePointEnd]}>
                  <View style={[styles.routeDot, styles.routeDotDestination]} />
                  <Text style={styles.routeTown}>{request.destination_town}</Text>
                  <Text style={styles.routeRole}>DELIVERY</Text>
                </View>
              </View>
              <Text style={styles.customerTrust}>
                From {request.business_name ?? request.customer_name}
                {request.customer_rating == null
                  ? " · New customer"
                  : ` · ${Number(request.customer_rating).toFixed(1)} from ${request.customer_review_count} ${request.customer_review_count === 1 ? "review" : "reviews"}`}
              </Text>
              <Disclosure title="About the sender">
              {request.customer_is_business ? (
                <View style={styles.businessIdentity}>
                  <BusinessLogo
                    logoUrl={request.business_logo_url}
                    name={request.business_name ?? request.customer_name}
                  />
                  <View style={styles.businessIdentityCopy}>
                    <Text style={styles.businessCustomerLabel}>Business customer</Text>
                    <Text style={styles.businessName}>
                      {request.business_name ?? request.customer_name}
                    </Text>
                    <Text style={styles.businessPostedBy}>
                      Posted by {request.customer_name}
                    </Text>
                  </View>
                </View>
              ) : <Text style={styles.customerTrust}>Posted by {request.customer_name}</Text>}
              {request.business_is_power_user ? (
                <Text style={styles.successText}>This business regularly uses ONYA, so this delivery could lead to repeat work.</Text>
              ) : null}
              {request.customer_latest_review ? (
                <Text style={styles.customerReview}>“{request.customer_latest_review}”</Text>
              ) : null}
              </Disclosure>
            </View>
            <View style={styles.detailStrip}>
              <Metric label="WEIGHT" value={`${Number(request.approximate_weight_kg)} KG`} />
              <Metric
                label="HANDLING"
                value={
                  request.temperature_controlled
                    ? `${request.minimum_temperature_c}–${request.maximum_temperature_c}°C`
                    : "AMBIENT"
                }
              />
              <Metric
                accent
                label="JOB VALUE"
                value={`$${((request.proposed_bounty_cents ?? 0) / 100).toFixed(0)}`}
              />
            </View>
            <View style={styles.privacy}>
              <Ionicons color={palette.muted} name="lock-closed-outline" size={18} />
                <Text style={styles.privacyText}>
                Exact addresses unlock after protected payment.
              </Text>
            </View>

            {submitted ? (
              <View style={styles.successPanel}>
                <Text style={styles.successTitle}>
                  {hasExistingOffer ? "Offer updated" : "Offer sent"}
                </Text>
                <Text style={styles.successText}>
                  The customer can now compare and select your offer.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.replace("/")}
                  style={styles.primaryAction}
                >
                  <Text style={styles.primaryActionText}>Return home</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.offerWorkspace}>
                <View style={styles.offerHeading}>
                  <View>
                    <Text style={styles.offerStep}>One offer, then sender confirmation</Text>
                    <Text style={styles.sectionTitle}>
                      {hasExistingOffer ? "Update your offer" : "Make an offer"}
                    </Text>
                  </View>
                  <Ionicons color={palette.coral} name="pricetag-outline" size={28} />
                </View>
                {hasExistingOffer ? (
                  <Text style={styles.existingOffer}>
                    Offer sent · Editing replaces your pending offer
                  </Text>
                ) : null}
                <Text style={styles.successText}>
                  {offerWindow
                    ? `Pickup ${offerWindow.pickup.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}. Deliver by ${offerWindow.delivery.toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" })}, based on your route.`
                    : "Your route's timing no longer fits this job. Update your route to make an offer."}
                </Text>
                {!offerWindow ? <Link href="/trips/new" style={styles.existingOffer}>Update route →</Link> : null}
                <Disclosure title="Change price or add a note" summary={validAmount ? `Your offer: $${Number(amount).toFixed(2)}` : "Enter your offer"}>
                <View style={styles.priceComparison}>
                  <View style={styles.jobPrice}>
                    <Text style={styles.priceLabel}>Job value</Text>
                    <Text style={styles.jobPriceValue}>
                      ${((request.proposed_bounty_cents ?? 0) / 100).toFixed(0)}
                    </Text>
                  </View>
                  <Ionicons color={palette.black} name="arrow-forward" size={22} />
                  <View style={styles.offerPrice}>
                    <Text style={styles.priceLabel}>Your offer · AUD</Text>
                    <View style={styles.offerInputRow}>
                      <Text style={styles.currencySymbol}>$</Text>
                      <TextInput
                        accessibilityLabel="Your offer"
                        inputMode="decimal"
                        value={amount}
                        onChangeText={setAmount}
                        style={styles.offerInput}
                      />
                    </View>
                  </View>
                </View>
                <Text style={styles.offerDelta}>
                  {validAmount ? offerDifferenceLabel(
                    Math.round(Number(amount || 0) * 100),
                    request.proposed_bounty_cents,
                  ) : "Enter an amount of at least $10."}
                </Text>
                <Text style={styles.label}>Message to customer</Text>
                <TextInput
                  accessibilityLabel="Message to customer"
                  multiline
                  placeholder="Optional — anything the sender should know?"
                  value={message}
                  onChangeText={setMessage}
                  style={[styles.input, styles.messageInput]}
                />
                </Disclosure>
                <Pressable
                  accessibilityRole="button"
                  disabled={!validAmount || !offerWindow || submitting}
                  onPress={() => void makeOffer()}
                  style={({ pressed }) => [
                    styles.primaryAction,
                    (pressed || submitting || !validAmount || !offerWindow) && styles.actionMuted,
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryActionText}>
                      {hasExistingOffer ? "Update offer" : "Send offer"}{validAmount ? ` · $${Number(amount).toFixed(2)}` : ""}
                    </Text>
                  )}
                </Pressable>
                <Text style={styles.successText}>This job is booked only after the sender selects your offer and payment is confirmed.</Text>
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
    </TransparentPage>
  );
}

function UnavailableState({
  message,
  onBack,
  onRetry,
  title,
}: {
  message: string;
  onBack: () => void;
  onRetry?: () => void;
  title: string;
}) {
  return (
    <View accessibilityRole="alert" style={styles.unavailableState}>
      <View style={styles.unavailableIcon}>
        <Ionicons color={palette.ink} name="file-tray-outline" size={25} />
      </View>
      <Text style={styles.unavailableTitle}>{title}</Text>
      <Text style={styles.unavailableMessage}>{message}</Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={styles.primaryAction}
        >
          <Text style={styles.primaryActionText}>Try again</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onBack}
        style={styles.backToSignals}
      >
        <Ionicons color={palette.ink} name="arrow-back-outline" size={18} />
        <Text style={styles.backToSignalsText}>Back to Find jobs</Text>
      </Pressable>
    </View>
  );
}

function Metric({
  accent = false,
  label,
  value,
}: {
  accent?: boolean;
  label: string;
  value: string;
}) {
  return (
    <View style={[styles.metric, accent ? styles.metricAccent : null]}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue}>{value}</Text>
    </View>
  );
}

function offerDifferenceLabel(offerCents: number, jobValueCents: number) {
  if (offerCents <= 0) return "Enter your price to compare";
  if (jobValueCents <= 0 || offerCents === jobValueCents) {
    return "Matches the job value";
  }
  const percentage = (
    (Math.abs(offerCents - jobValueCents) / jobValueCents) *
    100
  ).toFixed(1);
  return `${percentage}% ${offerCents > jobValueCents ? "over" : "under"} job value`;
}

function BusinessLogo({
  logoUrl,
  name,
}: {
  logoUrl: string | null;
  name: string;
}) {
  if (logoUrl) {
    return (
      <Image
        accessibilityLabel={`${name} logo`}
        source={{ uri: logoUrl }}
        style={styles.businessLogo}
      />
    );
  }

  return (
    <View
      accessibilityLabel={`${name} logo`}
      accessibilityRole="image"
      style={styles.businessLogoFallback}
    >
      <Text style={styles.businessLogoLetter}>
        {name.trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 480,
    paddingBottom: 48,
    width: "100%",
  },
  hero: {
    backgroundColor: palette.canvas,
    paddingBottom: 20,
    paddingHorizontal: 22,
    paddingTop: 14,
  },
  loadingState: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 360,
    padding: 24,
  },
  loadingText: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    marginTop: 14,
  },
  unavailableState: {
    alignItems: "center",
    alignSelf: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    margin: 22,
    maxWidth: 420,
    padding: 26,
    width: "auto",
  },
  unavailableIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    height: 50,
    justifyContent: "center",
    width: 50,
  },
  unavailableTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 23,
    lineHeight: 29,
    marginTop: 16,
    textAlign: "center",
  },
  unavailableMessage: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 20,
    marginTop: 8,
    textAlign: "center",
  },
  backToSignals: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    marginTop: 14,
    minHeight: 42,
  },
  backToSignalsText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 14,
  },
  heroTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7 },
  back: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 14,
  },
  liveSignal: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderColor: palette.brandSoft,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  liveSignalText: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 34,
    letterSpacing: -0.8,
    lineHeight: 43,
    marginTop: 34,
  },
  routeTrack: {
    alignItems: "center",
    flexDirection: "row",
    marginTop: 24,
  },
  routePoint: { flex: 1 },
  routePointEnd: { alignItems: "flex-end" },
  routeDot: {
    backgroundColor: palette.brand,
    borderRadius: 999,
    height: 12,
    marginBottom: 7,
    width: 12,
  },
  routeDotDestination: { backgroundColor: palette.ink },
  routeTown: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 19,
  },
  routeRole: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
    marginTop: 2,
    opacity: 0.75,
  },
  routeLine: {
    alignItems: "center",
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flex: 0.8,
    justifyContent: "center",
  },
  customerTrust: {
    color: palette.muted,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    marginTop: 22,
  },
  customerReview: {
    color: colours.muted,
    fontSize: 14,
    fontStyle: "italic",
    lineHeight: 20,
    marginHorizontal: 22,
    marginTop: 14,
  },
  businessIdentity: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    flexDirection: "row",
    gap: 14,
    marginTop: 24,
    padding: 14,
  },
  businessIdentityCopy: { flex: 1 },
  businessCustomerLabel: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 13,
  },
  businessNameLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
    marginTop: 5,
    opacity: 0.8,
  },
  businessName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 23,
    lineHeight: 27,
  },
  businessPostedBy: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 5,
    opacity: 0.9,
  },
  businessLogo: { backgroundColor: palette.white, height: 68, width: 68 },
  businessLogoFallback: {
    alignItems: "center",
    backgroundColor: palette.white,
    height: 68,
    justifyContent: "center",
    width: 68,
  },
  businessLogoLetter: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 38,
  },
  powerUserBubble: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 22,
    marginTop: 14,
    padding: 15,
  },
  powerUserIcon: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  powerUserCopy: { flex: 1 },
  powerUserTitle: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 13,
  },
  powerUserText: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  detailStrip: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    marginHorizontal: space.xl,
    marginTop: space.sm,
    minHeight: 92,
    overflow: "hidden",
    ...shadow.card,
  },
  metric: {
    borderRightColor: palette.outline,
    borderRightWidth: 1,
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 13,
  },
  metricAccent: { backgroundColor: palette.brandSoft },
  metricLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  metricValue: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 20,
    lineHeight: 24,
    marginTop: 4,
  },
  privacy: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginHorizontal: 22,
    marginTop: 18,
  },
  privacyText: {
    color: palette.muted,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 18,
  },
  offerWorkspace: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: 24,
    padding: 22,
    ...shadow.card,
  },
  offerHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  offerStep: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
  },
  sectionTitle: {
    color: colours.text,
    fontFamily: type.strong,
    fontSize: 29,
    lineHeight: 34,
  },
  existingOffer: {
    backgroundColor: palette.brandSoft,
    color: colours.primary,
    fontFamily: type.label,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  priceComparison: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 12,
    marginTop: 18,
    padding: 14,
  },
  jobPrice: { flex: 0.8 },
  offerPrice: { flex: 1.2 },
  priceLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  jobPriceValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    lineHeight: 32,
    marginTop: 3,
  },
  offerInputRow: {
    alignItems: "center",
    borderBottomColor: palette.cobalt,
    borderBottomWidth: 3,
    flexDirection: "row",
  },
  currencySymbol: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
  },
  offerInput: {
    color: palette.cobalt,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    minHeight: 40,
    paddingHorizontal: 4,
    paddingVertical: 0,
  },
  offerDelta: {
    alignSelf: "flex-end",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
    marginBottom: 22,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  label: {
    color: colours.text,
    fontFamily: type.label,
    fontSize: 13,
    marginBottom: 8,
  },
  input: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 18,
    borderWidth: 1,
    color: colours.text,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    marginBottom: 18,
    minHeight: 52,
    paddingHorizontal: 15,
  },
  messageInput: {
    backgroundColor: palette.canvas,
    minHeight: 112,
    paddingTop: 14,
    textAlignVertical: "top",
  },
  primaryAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    justifyContent: "center",
    minHeight: 62,
  },
  primaryActionText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 18,
  },
  actionMuted: { opacity: 0.55 },
  successPanel: {
    backgroundColor: colours.surface,
    borderRadius: radius.large,
    marginHorizontal: 22,
    marginTop: 24,
    padding: 20,
  },
  successTitle: { color: colours.primary, fontSize: 22, fontFamily: type.strong },
  successText: { color: colours.text, fontSize: 16, lineHeight: 23, marginBottom: 20, marginTop: 8 },
  error: {
    backgroundColor: palette.white,
    color: colours.error,
    fontSize: 15,
    margin: 24,
    padding: 16,
    textAlign: "center",
  },
});
