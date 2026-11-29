import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Share,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Disclosure } from "./Disclosure";
import { AccountJourney } from "./AccountJourney";
import { deliveryNextStep } from "../lib/deliveryPresentation";
import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";
import { NotificationBell } from "./NotificationBell";
import { HomeModeSwitch } from "./HomeModeSwitch";
import { HomeGreeting, HomeHero, PickupArtwork } from "./HomeDiscovery";
import { RouteMap } from "./RouteMap";
import { getDeliveryRouteGeometry, listMyDeliveries } from "../lib/deliveries";
import type { DeliverySummary } from "../lib/deliveries";
import type { DeliveryRouteGeometry } from "../lib/requests";
import {
  CARRIER_FOCUS_OPTIONS,
  carrierFocusLabels,
  getMyCarrierProfile,
  saveMyCarrierFocuses,
  type CarrierFocus,
} from "../lib/carrierProfile";
import {
  getOwnedTrip,
  listMatchingRequests,
  listMyPendingOffers,
  listOwnedTrips,
} from "../lib/marketplace";
import type { PendingCarrierOffer } from "../lib/marketplace";
import {
  listMyCarrierReviews,
  listReviewableDeliveries,
} from "../lib/reviews";
import type { CarrierReview, ReviewableDelivery } from "../lib/reviews";
import {
  getMyPayoutAccount,
  startStripeConnectOnboarding,
} from "../lib/payouts";
import type { CarrierPayoutAccount } from "../lib/payouts";
import { paymentProvider } from "../lib/payments";
import { requireSupabase } from "../lib/supabase";
import { palette, radius, type } from "../lib/theme";
import {
  carrierBadgeLabels,
  getMyCarrierTrustProfile,
} from "../lib/trust";
import type { CarrierTrustProfile } from "../lib/trust";
import { getMyCarrierVerification } from "../lib/verification";
import type { MyCarrierVerification } from "../lib/verification";
import { useAuth } from "../providers/AuthProvider";

type OwnedTrip = Awaited<ReturnType<typeof listOwnedTrips>>[number];
type Match = Awaited<ReturnType<typeof listMatchingRequests>>[number];
type DockTab = "run" | "signals" | "activity" | "me";
type SignalFilter = "all" | "cold" | "highPay";

const simpleStyles = StyleSheet.create({
  hero: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  title: { fontFamily: type.display, fontSize: 32, lineHeight: 38, letterSpacing: -1, color: palette.ink, marginBottom: 8 },
  body: { fontFamily: type.body, fontSize: 16, lineHeight: 23, color: palette.muted },
  meta: { fontFamily: type.body, fontSize: 13, lineHeight: 19, color: palette.muted, flexShrink: 1 },
  sectionTitle: { fontFamily: type.strong, fontSize: 18, color: palette.ink },
  route: { fontFamily: type.label, fontSize: 16, color: palette.ink },
  routeSummary: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: palette.surface, borderRadius: 18, padding: 15, marginTop: 14, borderWidth: 1, borderColor: palette.outline },
  routeIcon: { width: 40, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: palette.brandSoft },
  activeDelivery: { gap: 6, backgroundColor: "#E5F2E8", borderRadius: 18, padding: 16, marginBottom: 16, borderLeftWidth: 4, borderLeftColor: palette.success },
  jobs: { padding: 20, gap: 16 },
  listHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filter: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 24, backgroundColor: palette.surfaceMuted },
  filterSelected: { backgroundColor: palette.brand },
  filterText: { fontFamily: type.label, fontSize: 14, color: palette.ink },
  job: { backgroundColor: palette.surface, borderRadius: 22, padding: 18, gap: 14, borderWidth: 1, borderColor: palette.outline },
  jobArtwork: { width: 60, height: 66, borderRadius: 16, backgroundColor: "#FFF0D9", alignItems: "center", justifyContent: "center" },
  jobIdentity: { flex: 1, gap: 4 },
  jobCategory: { fontFamily: type.label, fontSize: 11, color: palette.muted },
  jobRoute: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 13, padding: 12, backgroundColor: "#F3F5FA" },
  jobCta: { color: palette.brand, fontFamily: type.strong, fontSize: 14 },
  jobTitle: { fontFamily: type.strong, fontSize: 19, lineHeight: 25, color: palette.ink, flex: 1 },
  pay: { alignItems: "flex-end" },
  amount: { fontFamily: type.display, fontSize: 28, color: palette.brand },
  link: { fontFamily: type.strong, fontSize: 14, color: palette.ink },
  textAction: { padding: 14, color: palette.ink, fontFamily: type.label, fontSize: 14 },
});

export function CarrierHome() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { session, signOut } = useAuth();
  const { tab, tripId } = useLocalSearchParams<{ tab?: DockTab; tripId?: string }>();
  const scrollRef = useRef<ScrollView>(null);
  const [activeDock, setActiveDock] = useState<DockTab>(tab === "me" ? "me" : "signals");
  const activeDockRef = useRef<DockTab>(tab === "me" ? "me" : "signals");
  const [showRunOverview, setShowRunOverview] = useState(false);
  const runLoadedRef = useRef(false);
  const runLoadingRef = useRef(false);
  const profileLoadedRef = useRef(false);
  const profileLoadingRef = useRef(false);
  const [firstName, setFirstName] = useState("there");
  const [trip, setTrip] = useState<OwnedTrip | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [pendingOffers, setPendingOffers] = useState<PendingCarrierOffer[]>([]);
  const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
  const [reviewable, setReviewable] = useState<ReviewableDelivery[]>([]);
  const [carrierReviews, setCarrierReviews] = useState<CarrierReview[]>([]);
  const [trustProfile, setTrustProfile] =
    useState<CarrierTrustProfile | null>(null);
  const [carrierVerification, setCarrierVerification] =
    useState<MyCarrierVerification>({
      documents: [],
      verification: null,
    });
  const [payoutAccount, setPayoutAccount] =
    useState<CarrierPayoutAccount | null>(null);
  const [payoutBusy, setPayoutBusy] = useState(false);
  const [payoutError, setPayoutError] = useState<string | null>(null);
  const [carrierFocuses, setCarrierFocuses] = useState<CarrierFocus[]>([
    "flexible",
  ]);
  const [showTestJobs, setShowTestJobs] = useState(false);
  const [signalFilter, setSignalFilter] = useState<SignalFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [runLoadError, setRunLoadError] = useState<string | null>(null);
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const loadRunData = useCallback(async () => {
    if (runLoadingRef.current) return;
    runLoadingRef.current = true;
    const firstLoad = !runLoadedRef.current;
    if (firstLoad) setLoading(true);
    else setRefreshing(true);
    setRunLoadError(null);

    try {
      const [
        profileResult,
        trips,
        reviewableDeliveries,
        deliveryResult,
        pendingOfferResult,
        carrierProfileResult,
      ] = await Promise.all([
        requireSupabase()
          .from("profiles")
          .select("full_name")
          .eq("id", session?.user.id ?? "")
          .single(),
        listOwnedTrips(),
        listReviewableDeliveries(),
        listMyDeliveries(),
        listMyPendingOffers(),
        getMyCarrierProfile(),
      ]);
      const selectedTrip = tripId
        ? trips.find((item) => item.id === tripId) ?? await getOwnedTrip(tripId)
        : null;
      const nextTrip = selectedTrip && new Date(selectedTrip.departure_window_end).getTime() > Date.now()
        ? selectedTrip
        : trips[0] ?? null;
      const nextMatches = nextTrip
        ? await listMatchingRequests(nextTrip.id)
        : [];

      setFirstName(profileResult.data?.full_name?.split(" ")[0] ?? "there");
      setTrip(nextTrip);
      setMatches(nextMatches);
      setPendingOffers(pendingOfferResult);
      setDeliveries(deliveryResult);
      setReviewable(reviewableDeliveries);
      setCarrierFocuses(carrierProfileResult?.focus_tags ?? ["flexible"]);
      runLoadedRef.current = true;
    } catch (caught) {
      setRunLoadError(
        caught instanceof Error
          ? caught.message
          : "ONYA could not refresh your latest run.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
      runLoadingRef.current = false;
    }
  }, [session?.user.id, tripId]);

  const loadProfileData = useCallback(async () => {
    if (profileLoadingRef.current) return;
    profileLoadingRef.current = true;
    setProfileLoadError(null);
    try {
      const [
        nextCarrierReviews,
        verificationResult,
        payoutAccountResult,
        trustProfileResult,
        carrierProfileResult,
      ] = await Promise.all([
        listMyCarrierReviews(),
        getMyCarrierVerification(),
        getMyPayoutAccount(),
        getMyCarrierTrustProfile(),
        getMyCarrierProfile(),
      ]);
      setCarrierReviews(nextCarrierReviews);
      setCarrierVerification(verificationResult);
      setPayoutAccount(payoutAccountResult);
      setTrustProfile(trustProfileResult);
      setCarrierFocuses(carrierProfileResult?.focus_tags ?? ["flexible"]);
      profileLoadedRef.current = true;
    } catch (caught) {
      setProfileLoadError(
        caught instanceof Error
          ? caught.message
          : "ONYA could not refresh your carrier profile.",
      );
    } finally {
      profileLoadingRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (tab === "run" || tab === "signals" || tab === "me") {
      setActiveDock(tab);
    }
  }, [tab]);

  useEffect(() => {
    activeDockRef.current = activeDock;
    if (activeDock === "me" && !profileLoadedRef.current) {
      void loadProfileData();
    }
  }, [activeDock, loadProfileData]);

  useFocusEffect(
    useCallback(() => {
      void loadRunData();
      if (activeDockRef.current === "me") void loadProfileData();
    }, [loadProfileData, loadRunData]),
  );

  const awaitingReview = useMemo(
    () => reviewable.find((item) => !item.my_review_id),
    [reviewable],
  );
  const activeDeliveries = useMemo(
    () =>
      deliveries.filter(
        (delivery) =>
          delivery.my_role === "carrier" &&
          !["completed", "cancelled", "disputed"].includes(
            delivery.delivery_state,
          ),
      ),
    [deliveries],
  );
  const publicMatches = useMemo(() => matches.filter((match) => !__DEV__ || showTestJobs || !/^RLS test /i.test(match.item_name)), [matches, showTestJobs]);
  const visibleMatches = useMemo(
    () =>
      publicMatches.filter((match) => {
        if (signalFilter === "cold") return match.temperature_controlled;
        if (signalFilter === "highPay") {
          return (match.proposed_bounty_cents ?? 0) >= 7500;
        }
        return true;
      }),
    [publicMatches, signalFilter],
  );

  function selectDock(tab: DockTab) {
    if (tab === "activity") {
      router.push({ pathname: "/activity", params: { mode: "carrier" } });
      return;
    }
    setActiveDock(tab);
    scrollRef.current?.scrollTo({ animated: false, y: 0 });
  }

  async function openStripePayoutSetup() {
    setPayoutBusy(true);
    setPayoutError(null);
    try {
      const result = await startStripeConnectOnboarding();
      setPayoutAccount(await getMyPayoutAccount());
      if (result.url) await Linking.openURL(result.url);
    } catch (caught) {
      setPayoutError(
        caught instanceof Error
          ? caught.message
          : "Could not open Stripe payout setup",
      );
    } finally {
      setPayoutBusy(false);
    }
  }

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.white}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.shell}>
        {activeDock === "me" ? (
          <ProfilePanel
            deliveries={deliveries}
            firstName={firstName}
            awaitingReview={awaitingReview}
            carrierFocuses={carrierFocuses}
            onSignOut={() => void signOut()}
            onStartPayoutSetup={() => void openStripePayoutSetup()}
            payoutAccount={payoutAccount}
            payoutBusy={payoutBusy}
            payoutError={payoutError}
            loadError={profileLoadError}
            reviews={carrierReviews}
            trustProfile={trustProfile}
            verification={carrierVerification}
          />
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.page,
              { paddingBottom: 24 },
            ]}
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={{
                backgroundColor: palette.canvas,
                height: insets.top,
              }}
            />
            {showRunOverview && (trip || activeDeliveries.length > 0) ? (
              <RunCockpit
                activeDeliveries={activeDeliveries}
                firstName={firstName}
                loading={loading}
                matches={publicMatches}
                onFindJobs={() => { setShowRunOverview(false); selectDock("signals"); }}
                pendingOffers={pendingOffers}
                trip={trip}
              />
            ) : (
              <View style={simpleStyles.hero}>
                <View style={styles.topBar}>
                  <View><Text style={styles.brand}>ONYA<Text style={{ color: palette.brand }}>.</Text></Text><HomeGreeting name={firstName} /></View>
                  <View style={styles.modeGroup}>
                    <NotificationBell compact />
                  </View>
                </View>
                <HomeModeSwitch mode="carrier" />
                {activeDeliveries[0] ? <Link asChild href={{ pathname: "/deliveries/[id]", params: { id: activeDeliveries[0].request_id, mode: "carrier" } }}>
                  <Pressable accessibilityRole="link" style={simpleStyles.activeDelivery}>
                    <Text style={simpleStyles.meta}>Your next delivery</Text>
                    <Text style={simpleStyles.sectionTitle}>{activeDeliveries[0].pickup_town} → {activeDeliveries[0].destination_town}</Text>
                    <Text style={simpleStyles.body}>{deliveryNextStep(activeDeliveries[0].delivery_state, "carrier")}</Text>
                    <Text style={simpleStyles.link}>Continue delivery →</Text>
                  </Pressable>
                </Link> : null}
                <HomeHero mode="carrier" />
                {trip ? <View style={simpleStyles.routeSummary}>
                  <View style={simpleStyles.routeIcon}><Ionicons name="navigate" size={23} color={palette.brand} /></View>
                  <View style={{ flex: 1, gap: 4 }}><Text style={simpleStyles.route}>{trip.origin_town} → {trip.destination_town}</Text><Text style={simpleStyles.meta}>{new Date(trip.departure_window_start).toLocaleString("en-AU", { weekday: "short", hour: "numeric", minute: "2-digit" })}</Text></View>
                  <Link href="/trips/new" style={simpleStyles.textAction}>Change →</Link>
                </View> : null}
              </View>
            )}

            {refreshing ? (
              <View accessibilityLiveRegion="polite" style={styles.refreshStatus}>
                <ActivityIndicator color={palette.brand} size="small" />
                <Text style={styles.refreshStatusText}>Refreshing your latest run…</Text>
              </View>
            ) : null}

            {runLoadError ? (
              <View accessibilityLiveRegion="polite" style={styles.loadError}>
                <View style={styles.loadErrorCopy}>
                  <Text style={styles.loadErrorTitle}>Couldn’t refresh this run</Text>
                  <Text style={styles.loadErrorText}>{runLoadError}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void loadRunData()}
                  style={styles.loadErrorAction}
                >
                  <Text style={styles.loadErrorActionText}>Retry</Text>
                </Pressable>
              </View>
            ) : null}

            {!showRunOverview ? (
              <>
                {loading ? (
                  <View style={styles.loading}>
                    <ActivityIndicator color={palette.brand} />
                  </View>
                ) : !trip ? (
                  <View style={styles.emptyRoute}>
                    <View style={styles.emptyRouteIcon}>
                      <Ionicons color={palette.brand} name="map-outline" size={26} />
                    </View>
                    <Text style={styles.condensedHeading}>Where are you heading?</Text>
                    <Text style={styles.emptyText}>
                      Choose where and when you can deliver. We’ll show jobs that fit.
                    </Text>
                    <Link asChild href="/trips/new">
                      <Pressable accessibilityRole="link" style={styles.routeSetupAction}>
                        <Text style={styles.routeSetupActionText}>Find jobs on my route</Text>
                        <Ionicons color={palette.white} name="arrow-forward" size={20} />
                      </Pressable>
                    </Link>
                    <Text style={styles.routeSetupMeta}>
                      Add your start, destination, travel time and vehicle.
                    </Text>
                  </View>
                ) : (
                  <View>
                  <SignalsDashboard
                    allMatches={publicMatches}
                    carrierFocuses={carrierFocuses}
                    filter={signalFilter}
                    matches={visibleMatches}
                    onFilter={setSignalFilter}
                    pendingOffers={pendingOffers}
                    trip={trip}
                  />
                  {__DEV__ ? <Disclosure title="Developer tools"><Pressable accessibilityRole="checkbox" accessibilityState={{ checked: showTestJobs }} onPress={() => setShowTestJobs(!showTestJobs)} style={{ padding: 16 }}><Text style={{ color: palette.muted }}>{showTestJobs ? "Hide" : "Show"} internal test jobs</Text></Pressable></Disclosure> : null}
                  </View>
                )}
              </>
            ) : null}
            {trip || activeDeliveries.length > 0 ? <Pressable accessibilityRole="button" style={simpleStyles.textAction} onPress={() => setShowRunOverview(value => !value)}><Text style={simpleStyles.link}>{showRunOverview ? "Back to jobs" : "Map & run overview"}</Text></Pressable> : null}
          </ScrollView>
        )}
      </View>
    </EdgeToEdgeSafeArea>
  );
}

function RunCockpit({
  activeDeliveries,
  firstName,
  loading,
  matches,
  onFindJobs,
  pendingOffers,
  trip,
}: {
  activeDeliveries: DeliverySummary[];
  firstName: string;
  loading: boolean;
  matches: Match[];
  onFindJobs: () => void;
  pendingOffers: PendingCarrierOffer[];
  trip: OwnedTrip | null;
}) {
  const primaryMatch = matches[0];
  const activeDelivery = activeDeliveries[0];
  const pendingOffer = pendingOffers.find(
    (offer) => offer.request_id === primaryMatch?.request_id,
  );
  const origin = trip?.origin_town ?? primaryMatch?.pickup_town ?? "Gold Coast";
  const originPostcode =
    trip?.origin_postcode ?? primaryMatch?.pickup_postcode ?? "";
  const originSuburb = origin;
  const originAddress = [originSuburb, originPostcode, "Australia"]
    .filter(Boolean)
    .join(", ");
  const pickupTown = activeDelivery?.pickup_address_line?.match(/,\s*([^,]+?)\s+(?:QLD|NSW)\s+\d{4}/i)?.[1] ?? activeDelivery?.pickup_town ?? primaryMatch?.pickup_town ?? origin;
  const pickupBusiness =
    activeDelivery?.pickup_business_name ??
    (primaryMatch?.item_name === "Restaurant seafood order"
      ? "Coastal Seafood Supply"
      : "Marketplace pickup");
  const nextRequestId = activeDelivery?.request_id ?? primaryMatch?.request_id;
  const [routeGeometry, setRouteGeometry] =
    useState<DeliveryRouteGeometry | null>(null);
  const pickupStart = activeDelivery?.estimated_pickup_at
    ? new Date(activeDelivery.estimated_pickup_at)
    : activeDelivery?.earliest_pickup_at
      ? new Date(activeDelivery.earliest_pickup_at)
      : pendingOffer?.estimated_pickup_at
        ? new Date(pendingOffer.estimated_pickup_at)
        : primaryMatch?.earliest_pickup_at
          ? new Date(primaryMatch.earliest_pickup_at)
          : null;
  const pickupEnd = pickupStart
    ? new Date(pickupStart.getTime() + 30 * 60 * 1000)
    : null;
  const etaMinutes = activeDelivery?.eta_minutes;
  const nextWeight = Number(
    activeDelivery?.approximate_weight_kg ??
      primaryMatch?.approximate_weight_kg ??
      0,
  );
  const isChilled =
    activeDelivery?.temperature_controlled ??
    primaryMatch?.temperature_controlled ??
    false;
  const confirmedCents = activeDeliveries.reduce(
    (sum, delivery) => sum + (delivery.carrier_earning_cents ?? 0),
    0,
  );
  const expectedCents = confirmedCents;
  const destinationAddress = [
    activeDelivery?.pickup_address_line,
    pickupTown,
    activeDelivery ? null : primaryMatch?.pickup_postcode,
    "Australia",
  ]
    .filter(Boolean)
    .join(", ");
  const routeUrl = useMemo(
    () =>
      `https://maps.google.com/maps?saddr=${encodeURIComponent(
        originAddress,
      )}&daddr=${encodeURIComponent(destinationAddress)}&dirflg=d&output=embed`,
    [destinationAddress, originAddress],
  );
  const time = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat("en-AU", {
          hour: "2-digit",
          hour12: false,
          minute: "2-digit",
        }).format(value)
      : "--:--";
  const hasRun = Boolean(activeDelivery || primaryMatch || trip);
  const avatarInitial = (firstName.trim().charAt(0) || "J").toUpperCase();

  useEffect(() => {
    let active = true;
    setRouteGeometry(null);
    if (!nextRequestId) {
      return () => {
        active = false;
      };
    }
    void getDeliveryRouteGeometry(nextRequestId)
      .then((geometry) => {
        if (active) setRouteGeometry(geometry);
      })
      .catch(() => {
        if (active) setRouteGeometry(null);
      });
    return () => {
      active = false;
    };
  }, [nextRequestId]);

  if (loading && !hasRun) {
    return (
      <View style={styles.calmLoading}>
        <ActivityIndicator color={palette.black} />
      </View>
    );
  }

  return (
    <View style={styles.calmHome}>
      <View style={styles.calmHeader}>
        <Text style={styles.calmBrand}>ONYA</Text>
        <View style={styles.calmAvatar}>
          <Text style={styles.calmAvatarText}>{avatarInitial}</Text>
        </View>
      </View>

      <View style={styles.calmIntro}>
        <Text style={styles.calmTitle}>
          {activeDelivery ? "Your next delivery" : hasRun ? "Jobs on your route" : "Plan your next run"}
        </Text>
        <Text style={styles.calmSubtitle}>
          {hasRun
            ? activeDelivery ? deliveryNextStep(activeDelivery.delivery_state, "carrier") : "Choose a job to see its pickup details"
            : "Find jobs that fit the route you already drive"}
        </Text>
      </View>

      <View style={styles.calmMapFrame}>
        <RouteMap
          destinationLabel={pickupBusiness}
          geometry={routeGeometry}
          onLoad={() => undefined}
          originLabel={originSuburb}
          originName={firstName}
          title={`Route to ${pickupBusiness}`}
          tone="calm"
          url={routeUrl}
        />
        <View style={[styles.calmMapWash, { pointerEvents: "none" }]} />
        <View style={[styles.calmMapBadge, { pointerEvents: "none" }]}>
          <Ionicons color={palette.white} name="navigate" size={14} />
          <Text style={styles.calmMapBadgeText}>
            {etaMinutes == null ? "ROUTE READY" : `${etaMinutes} MIN`}
          </Text>
        </View>
      </View>

      <View style={styles.calmDetails}>
        <Text numberOfLines={1} style={styles.calmBusiness}>{pickupBusiness}</Text>
        <View style={styles.calmLocationRow}>
          <Ionicons color={palette.muted} name="location-outline" size={21} />
          <Text style={styles.calmLocation}>Pickup · {pickupTown}</Text>
        </View>

        <View style={styles.calmFacts}>
          <View style={styles.calmFact}>
            <View style={styles.calmFactIconSlot}>
              <Ionicons color={palette.ink} name="time-outline" size={30} />
            </View>
            <Text numberOfLines={1} style={styles.calmFactText}>
              {time(pickupStart)}–{time(pickupEnd)}
            </Text>
          </View>
          <View style={styles.calmFactDivider} />
          <View style={styles.calmFact}>
            <View style={styles.calmFactIconSlot}>
              <MaterialCommunityIcons
                color={palette.ink}
                name={isChilled ? "snowflake" : "package-variant-closed"}
                size={31}
              />
            </View>
            <Text numberOfLines={1} style={styles.calmFactText}>
              {isChilled ? "Chilled" : "Ambient"}
            </Text>
          </View>
          <View style={styles.calmFactDivider} />
          <View style={styles.calmFact}>
            <View style={styles.calmFactIconSlot}>
              <Ionicons color={palette.ink} name="bag-handle-outline" size={30} />
            </View>
            <Text numberOfLines={1} style={styles.calmFactText}>
              {nextWeight || "—"} kg
            </Text>
          </View>
        </View>

        {hasRun ? (
          <Link
            asChild
            href={{
              pathname: "/navigation",
              params: {
                destination: destinationAddress,
                marketplaceRequestId: activeDelivery ? "" : primaryMatch?.request_id ?? "",
                etaMinutes: etaMinutes?.toString() ?? "",
                offerStatus: activeDelivery ? "accepted" : pendingOffer ? "pending" : "open",
                origin: originAddress,
                pickupAt:
                  activeDelivery?.estimated_pickup_at ??
                  primaryMatch?.earliest_pickup_at ??
                  "",
                pickupName: pickupBusiness,
                requestId: activeDelivery?.request_id ?? "",
                tripId: trip?.id ?? "",
              },
            }}
          >
            <Pressable accessibilityRole="link" style={styles.calmPrimaryAction}>
              <Ionicons color={palette.white} name="navigate" size={26} />
              <Text style={styles.calmPrimaryActionText}>Navigate</Text>
            </Pressable>
          </Link>
        ) : (
          <Link asChild href="/trips/new">
            <Pressable accessibilityRole="link" style={styles.calmPrimaryAction}>
              <Ionicons color={palette.white} name="map-outline" size={26} />
              <Text style={styles.calmPrimaryActionText}>Plan my route</Text>
            </Pressable>
          </Link>
        )}

        <View style={styles.calmProgressHeader}>
          <Text style={styles.calmProgressLabel}>{activeDeliveries.length} active deliveries</Text>
          {nextRequestId ? (
            <Link asChild href={{ pathname: "/deliveries/[id]", params: { id: nextRequestId } }}>
              <Pressable accessibilityRole="link" style={styles.calmRouteLinkRow}>
                <Text style={styles.calmRouteLink}>View delivery</Text>
                <Ionicons color="#184FE8" name="chevron-forward" size={17} />
              </Pressable>
            </Link>
          ) : (
            <Pressable accessibilityRole="button" onPress={onFindJobs}>
              <Text style={styles.calmRouteLink}>Find jobs</Text>
            </Pressable>
          )}
        </View>

        <Link asChild href={{ pathname: "/activity", params: { mode: "carrier" } }}>
          <Pressable accessibilityRole="link" style={styles.calmEarnings}>
            <View style={styles.calmEarningsIcon}>
              <Ionicons color={palette.black} name="wallet-outline" size={28} />
            </View>
            <Text style={styles.calmEarningsAmount}>${(expectedCents / 100).toFixed(0)}</Text>
            <Text style={styles.calmEarningsLabel}>confirmed earnings</Text>
            <Ionicons color="#6E7471" name="chevron-forward" size={20} />
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

export function LegacyRunCockpit({
  activeDeliveries,
  loading,
  matches,
  pendingOffers,
  trip,
}: {
  activeDeliveries: DeliverySummary[];
  loading: boolean;
  matches: Match[];
  pendingOffers: PendingCarrierOffer[];
  trip: OwnedTrip | null;
}) {
  const [shareStatus, setShareStatus] = useState("Share your live location and run status.");
  const primaryMatch =
    matches.find((match) => match.item_name === "Restaurant seafood order") ??
    matches[0];
  const addOn =
    matches.find((match) => match.item_name === "Bakery supply cartons") ??
    matches.find((match) => match.request_id !== primaryMatch?.request_id);
  const activeDelivery = activeDeliveries[0];
  const runNumber =
    activeDelivery?.collection_reference?.match(/\d+/)?.[0] ??
    trip?.id.slice(-3) ??
    "---";
  const origin = trip?.origin_town ?? primaryMatch?.pickup_town ?? "Gold Coast";
  const destination =
    trip?.destination_town ??
    primaryMatch?.destination_town ??
    "Murwillumbah";
  const pickupTown = activeDelivery?.pickup_town ?? primaryMatch?.pickup_town ?? origin;
  const nextName =
    activeDelivery?.item_name ??
    primaryMatch?.item_name ??
    "Restaurant seafood order";
  const nextRequestId =
    activeDelivery?.request_id ?? primaryMatch?.request_id;
  const pendingOffer = pendingOffers.find(
    (offer) => offer.request_id === primaryMatch?.request_id,
  );
  const pickupStart = activeDelivery?.estimated_pickup_at
    ? new Date(activeDelivery.estimated_pickup_at)
    : activeDelivery?.earliest_pickup_at
      ? new Date(activeDelivery.earliest_pickup_at)
      : pendingOffer?.estimated_pickup_at
        ? new Date(pendingOffer.estimated_pickup_at)
    : primaryMatch?.earliest_pickup_at
      ? new Date(primaryMatch.earliest_pickup_at)
      : null;
  const pickupEnd = pickupStart
    ? new Date(pickupStart.getTime() + 30 * 60 * 1000)
    : null;
  const time = (value: Date | null) =>
    value
      ? new Intl.DateTimeFormat("en-AU", {
          hour: "2-digit",
          hour12: false,
          minute: "2-digit",
        }).format(value)
      : "--:--";
  const protectedCents = pendingOffers.reduce(
    (sum, offer) => sum + offer.amount_cents,
    0,
  );
  const confirmedCents =
    activeDeliveries.reduce((sum, delivery) => {
      return sum + (delivery.carrier_earning_cents ?? 0);
    }, 0);
  const totalCents = confirmedCents + protectedCents;
  const totalCapacity = Number(trip?.available_weight_kg ?? 0);
  const allocatedWeight = activeDeliveries.reduce(
    (sum, delivery) => sum + Number(delivery.approximate_weight_kg ?? 0),
    0,
  );
  const freeWeight = Math.max(totalCapacity - allocatedWeight, 0);
  const addOnAmount = (addOn?.proposed_bounty_cents ?? 4500) / 100;
  const isLiveDelivery = Boolean(activeDelivery);
  const totalStops = activeDeliveries.length * 2;
  const progressStops = activeDeliveries.reduce((sum, delivery) => {
    if (
      ["delivered_pending_confirmation", "completed"].includes(
        delivery.delivery_state,
      )
    ) {
      return sum + 2;
    }
    if (
      ["collected", "in_transit", "arriving"].includes(
        delivery.delivery_state,
      )
    ) {
      return sum + 1;
    }
    return sum;
  }, 0);
  const finishAt =
    activeDeliveries
      .map((delivery) => delivery.estimated_delivery_at)
      .filter((value): value is string => Boolean(value))
      .map((value) => new Date(value))
      .sort((left, right) => right.getTime() - left.getTime())[0] ??
    (trip?.expected_arrival_at ? new Date(trip.expected_arrival_at) : null);
  const etaMinutes = activeDelivery?.eta_minutes;
  const pickupBusiness =
    activeDelivery?.pickup_business_name ??
    (primaryMatch?.item_name === "Restaurant seafood order"
      ? "Coastal Seafood Supply"
      : "Marketplace pickup");
  const nextWeight = Number(
    activeDelivery?.approximate_weight_kg ??
      primaryMatch?.approximate_weight_kg ??
      0,
  );
  const isChilled =
    activeDelivery?.temperature_controlled ??
    primaryMatch?.temperature_controlled ??
    false;
  const minimumTemperature = Number(activeDelivery?.minimum_temperature_c ?? 0);
  const maximumTemperature = Number(activeDelivery?.maximum_temperature_c ?? 5);
  const runStatus = activeDelivery
    ? activeDelivery.delivery_state === "accepted"
      ? "CONFIRMED"
      : activeDelivery.delivery_state.replaceAll("_", " ").toUpperCase()
    : pendingOffer
      ? "PLANNED"
      : "OPEN";

  async function shareRun() {
    const result = await Share.share({
      message: `I’m on ONYA Run ${runNumber} from ${origin} to ${destination}. Next stop: ${pickupTown}.`,
      title: `Share ONYA Run ${runNumber}`,
    });
    if (result.action === Share.sharedAction) {
      setShareStatus("Run status shared.");
    }
  }

  return (
    <View style={styles.runCockpit}>
      <View style={styles.runHero}>
        <View style={styles.runTopBar}>
          <Text style={styles.runBrand}>ONYA</Text>
          <View style={styles.runStatusGroup}>
            <View style={styles.onTimeBadge}>
              <Text style={styles.onTimeText}>{runStatus}</Text>
            </View>
            <NotificationBell compact />
            <Link asChild href={{ pathname: "/activity", params: { mode: "carrier" } }}>
              <Pressable
                accessibilityLabel="Open delivery activity"
                accessibilityRole="link"
                style={styles.runScanMark}
              >
                <Ionicons color={palette.white} name="scan-outline" size={20} />
              </Pressable>
            </Link>
          </View>
        </View>
        <View style={styles.runHeroMeta}>
          <View style={styles.runIdentity}>
            <Text style={styles.runLabel}>RUN</Text>
            <Text style={styles.runNumber}>{runNumber}</Text>
          </View>
          <Text style={styles.runReady}>
            {activeDelivery ? "Your run. Ready." : "Build your next run."}
          </Text>
        </View>
        <Text style={styles.runRoute}>
          {origin.toUpperCase()}  →  {destination.toUpperCase()}
        </Text>
      </View>

      <View style={styles.progressPanel}>
        <View style={styles.progressHeader}>
          <Text style={styles.progressLabel}>ROUTE PROGRESS</Text>
          <Text style={styles.progressValue}>
            {progressStops} OF {totalStops} STOPS
          </Text>
          <Text style={styles.progressFinish}>
            EST. FINISH {time(finishAt)}
          </Text>
        </View>
        <View style={styles.progressRail}>
          <View style={styles.progressStart} />
          <View style={styles.progressLine}>
            <View style={[styles.progressDot, { left: "31%" }]} />
            <View style={[styles.progressDot, { left: "68%" }]} />
          </View>
          <View style={styles.progressEnd} />
        </View>
        <View style={styles.progressEnds}>
          <Text style={styles.progressEndLabel}>START</Text>
          <Text style={styles.progressEndLabel}>DELIVERED</Text>
        </View>
      </View>

      <View style={styles.nextStopPanel}>
        <View style={styles.nextStopHeading}>
          <View>
            <Text style={styles.nextStopEyebrow}>NEXT STOP</Text>
            <Text style={styles.pickupHeading}>PICK UP</Text>
          </View>
          <View style={styles.nextStopDistance}>
            <View style={styles.etaBadge}>
              <Text style={styles.etaBadgeText}>
                {etaMinutes == null ? "ETA PENDING" : `${etaMinutes} MIN AWAY`}
              </Text>
            </View>
            <View style={styles.distanceLine}>
              <Ionicons color={palette.black} name="location-outline" size={18} />
              <Text style={styles.distanceText}>
                {activeDelivery ? "TRACKING LIVE" : "ROUTE PLANNED"}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.stopBusinessRow}>
          <View style={styles.stopIconBox}>
            <Ionicons color={palette.black} name="fish" size={40} />
          </View>
          <View style={styles.stopBusinessCopy}>
            <Text style={styles.stopItem}>{nextName}</Text>
            <Text numberOfLines={1} style={styles.stopBusiness}>
              {pickupBusiness.toUpperCase()}
            </Text>
            <Text style={styles.stopTown}>{pickupTown.toUpperCase()}</Text>
          </View>
        </View>
        <View style={styles.stopFacts}>
          <View style={styles.stopFact}>
            <Ionicons color={palette.black} name="time-outline" size={22} />
            <View>
              <Text style={styles.stopFactLabel}>PICKUP WINDOW</Text>
              <Text style={styles.stopFactValue}>
                {time(pickupStart)}–{time(pickupEnd)}
              </Text>
            </View>
          </View>
          <View style={styles.stopFactDivider} />
          <View style={styles.stopFactSmall}>
            <Ionicons color={palette.black} name="bag-handle-outline" size={25} />
            <Text style={styles.stopFactValue}>
              {nextWeight} KG
            </Text>
          </View>
          <View style={styles.stopFactDivider} />
          <View style={styles.stopFactSmall}>
            <Ionicons
              color={isChilled ? palette.cobalt : palette.black}
              name={isChilled ? "snow-outline" : "cube-outline"}
              size={25}
            />
            <Text style={isChilled ? styles.chilledValue : styles.stopFactValue}>
              {isChilled
                ? `CHILLED ${minimumTemperature}–${maximumTemperature}°C`
                : "AMBIENT"}
            </Text>
          </View>
        </View>
      </View>

      <Link
        asChild
        href={{
          pathname: "/navigation",
          params: {
            destination:
              activeDelivery?.pickup_address_line ??
              `${pickupBusiness}, ${pickupTown}, Australia`,
            marketplaceRequestId: activeDelivery
              ? ""
              : primaryMatch?.request_id ?? "",
            etaMinutes: activeDelivery?.eta_minutes?.toString() ?? "",
            offerStatus: activeDelivery
              ? "accepted"
              : pendingOffer
                ? "pending"
                : "open",
            origin: `${origin}, Australia`,
            pickupAt:
              activeDelivery?.estimated_pickup_at ??
              primaryMatch?.earliest_pickup_at ??
              "",
            pickupName: pickupBusiness,
            requestId: activeDelivery?.request_id ?? "",
            tripId: trip?.id ?? "",
          },
        }}
      >
        <Pressable
          accessibilityLabel="Navigate to pickup"
          accessibilityRole="link"
          style={styles.navigateAction}
        >
          <Ionicons color={palette.black} name="navigate" size={26} />
          <Text style={styles.navigateActionText}>NAVIGATE TO PICKUP</Text>
        </Pressable>
      </Link>

      <View style={styles.moneyPanel}>
        <Text style={styles.moneyHeading}>RUN MONEY</Text>
        <View style={styles.moneyGrid}>
          <MoneyColumn
            amount={confirmedCents / 100}
            caption="After fees"
            label="CONFIRMED"
          />
          <View style={styles.moneyDivider} />
          <MoneyColumn
            amount={protectedCents / 100}
            caption="Minimum"
            label="PROTECTED"
          />
          <View style={styles.moneyDivider} />
          <MoneyColumn
            amount={totalCents / 100}
            caption="Run potential"
            label="TOTAL"
            primary
          />
        </View>
      </View>

      <View style={styles.capacityPanel}>
        <View style={styles.capacityHeader}>
          <Text style={styles.capacityLabel}>CAPACITY</Text>
          <Text style={styles.capacityLabel}>CHILLED SPACE AVAILABLE</Text>
        </View>
        <View style={styles.capacityMain}>
          <View style={styles.capacityAllocated}>
            <Text style={styles.capacityBig}>{allocatedWeight}</Text>
            <Text style={styles.capacityOf}> / {totalCapacity} KG</Text>
          </View>
          <View style={styles.capacityBar}>
            <View
              style={[
                styles.capacityFill,
                {
                  width: `${
                    totalCapacity > 0
                      ? Math.min(
                          Math.round((allocatedWeight / totalCapacity) * 100),
                          100,
                        )
                      : 0
                  }%`,
                },
              ]}
            />
          </View>
          <View>
            <Text style={styles.capacityBig}>{freeWeight}</Text>
            <Text style={styles.capacityCaption}>KG FREE</Text>
          </View>
        </View>
        <View style={styles.capacityDetail}>
          <View style={styles.capacityDetailItem}>
            <Ionicons color={palette.black} name="cube-outline" size={21} />
            <Text style={styles.capacityDetailText}>{allocatedWeight} KG ALLOCATED</Text>
          </View>
          <View style={styles.capacityDetailDivider} />
          <View style={styles.capacityDetailItem}>
            <Ionicons color={palette.black} name="snow-outline" size={21} />
            <Text style={styles.capacityDetailBlue}>CHILLED AVAILABLE</Text>
          </View>
          <View style={styles.capacityDetailDivider} />
          <View style={styles.capacityDetailItem}>
            <Ionicons color={palette.black} name="briefcase-outline" size={21} />
            <Text style={styles.capacityDetailText}>{freeWeight} KG FREE</Text>
          </View>
        </View>
      </View>

      {addOn && trip ? (
        <View style={styles.addOnStrip}>
          <View style={styles.addOnFlag}>
            <Text style={styles.addOnFlagText}>SMART{"\n"}ADD-ON</Text>
          </View>
          <View style={styles.addOnBody}>
            <View style={styles.addOnTitleRow}>
              <Ionicons color={palette.black} name="cube-outline" size={28} />
              <Text numberOfLines={1} style={styles.addOnTitle}>
                {addOn.item_name}
              </Text>
              <Text style={styles.addOnAmount}>+${addOnAmount.toFixed(0)}</Text>
            </View>
            <View style={styles.addOnMetaRow}>
              <View style={styles.addOnMeta}>
                <Ionicons color={palette.black} name="time-outline" size={15} />
                <Text style={styles.addOnMetaText}>+8 MIN DETOUR</Text>
              </View>
              <View style={styles.addOnMeta}>
                <Ionicons color={palette.black} name="cube-outline" size={15} />
                <Text style={styles.addOnMetaText}>
                  {Number(addOn.approximate_weight_kg)} KG AMBIENT
                </Text>
              </View>
              <Link
                asChild
                href={{
                  pathname: "/marketplace/[id]",
                  params: { id: addOn.request_id, tripId: trip.id },
                }}
              >
                <Pressable accessibilityRole="link" style={styles.addOnView}>
                  <Text style={styles.addOnViewText}>VIEW</Text>
                </Pressable>
              </Link>
            </View>
          </View>
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        onPress={() => void shareRun()}
        style={styles.safetyRow}
      >
        <View style={styles.safetyIcon}>
          <Ionicons color={palette.black} name="people-outline" size={24} />
        </View>
        <View style={styles.safetyCopy}>
          <Text style={styles.safetyTitle}>SAFETY & SHARE RUN</Text>
          <Text style={styles.safetyMeta}>{shareStatus}</Text>
        </View>
        <Ionicons color={palette.black} name="arrow-forward-outline" size={28} />
      </Pressable>

      {isLiveDelivery && nextRequestId ? (
        <Link
          asChild
          href={{
            pathname: "/deliveries/[id]",
            params: { id: nextRequestId },
          }}
        >
          <Pressable accessibilityRole="link" style={styles.deliveryWorkspaceLink}>
            <Text style={styles.deliveryWorkspaceText}>OPEN DELIVERY WORKSPACE</Text>
          </Pressable>
        </Link>
      ) : null}

      {!trip && !loading ? (
        <Link asChild href="/trips/new">
          <Pressable accessibilityRole="link" style={styles.planRouteFallback}>
            <Text style={styles.planRouteFallbackText}>PLAN THIS RUN</Text>
          </Pressable>
        </Link>
      ) : null}
    </View>
  );
}

function MoneyColumn({
  amount,
  caption,
  label,
  primary = false,
}: {
  amount: number;
  caption: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <View style={styles.moneyColumn}>
      <Text style={[styles.moneyAmount, primary ? styles.moneyAmountPrimary : null]}>
        ${amount.toFixed(0)}
      </Text>
      <Text style={styles.moneyLabel}>{label}</Text>
      <Text style={styles.moneyCaption}>{caption}</Text>
    </View>
  );
}

function SignalsDashboard({
  allMatches, filter, matches, onFilter, pendingOffers, trip,
}: {
  allMatches: Match[];
  carrierFocuses: CarrierFocus[];
  filter: SignalFilter;
  matches: Match[];
  onFilter: (filter: SignalFilter) => void;
  pendingOffers: PendingCarrierOffer[];
  trip: OwnedTrip;
}) {
  const [showAll, setShowAll] = useState(false);
  const offerByRequestId = useMemo(
    () => new Map(pendingOffers.map(offer => [offer.request_id, offer])),
    [pendingOffers],
  );
  const shown = showAll ? matches : matches.slice(0, 3);
  return (
    <View style={simpleStyles.jobs}>
      <View style={simpleStyles.listHeading}>
        <Text style={simpleStyles.sectionTitle}>Jobs on your route</Text>
        <Text style={simpleStyles.meta}>{matches.length} available</Text>
      </View>
      <View accessibilityRole="tablist" style={simpleStyles.filters}>
        {([{ label: "All jobs", value: "all" }, { label: "Chilled", value: "cold" }, { label: "$75+", value: "highPay" }] as const).map(item => (
          <Pressable key={item.value} accessibilityRole="tab" accessibilityState={{ selected: filter === item.value }}
            onPress={() => { onFilter(item.value); setShowAll(false); }}
            style={[simpleStyles.filter, filter === item.value && simpleStyles.filterSelected]}>
            <Text style={[simpleStyles.filterText, filter === item.value && { color: palette.white }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
      {shown.map(match => {
        const offer = offerByRequestId.get(match.request_id);
        return <Link asChild key={match.request_id} href={{ pathname: "/marketplace/[id]", params: { id: match.request_id, tripId: trip.id } }}>
          <Pressable accessibilityRole="link" style={simpleStyles.job}>
            <View style={simpleStyles.listHeading}>
              <View style={[simpleStyles.jobArtwork, match.temperature_controlled && { backgroundColor: "#E5F2E8" }]}><PickupArtwork kind={match.temperature_controlled ? "groceries" : "parcel"} size={58} /></View>
              <View style={simpleStyles.jobIdentity}>
                <Text style={simpleStyles.jobCategory}>{match.temperature_controlled ? "Chilled delivery" : "Pickup & delivery"}</Text>
                <Text style={simpleStyles.jobTitle}>{match.item_name}</Text>
              </View>
              <View style={simpleStyles.pay}>
                <Text style={simpleStyles.amount}>${((offer?.amount_cents ?? match.proposed_bounty_cents ?? 0) / 100).toFixed(0)}</Text>
                <Text style={simpleStyles.meta}>{offer ? "Your offer" : "Job value"}</Text>
              </View>
            </View>
            <View style={simpleStyles.jobRoute}>
              <Ionicons name="location" color={palette.brand} size={18} />
              <Text style={[simpleStyles.route, { flex: 1, fontSize: 14 }]}>{match.pickup_town} → {match.destination_town}</Text>
            </View>
            <Text style={simpleStyles.meta}>{Number(match.approximate_weight_kg)} kg{match.required_vehicle_type ? ` · ${match.required_vehicle_type.replaceAll("_", " ")}` : ""}{match.temperature_controlled ? ` · Chilled ${match.minimum_temperature_c}–${match.maximum_temperature_c}°C` : ""}</Text>
            <View style={simpleStyles.listHeading}>
              <Text style={simpleStyles.meta}>{offer ? "Waiting for sender" : "Review details before offering"}</Text>
              <Text style={simpleStyles.jobCta}>{offer ? "View offer" : "View job"} →</Text>
            </View>
          </Pressable>
        </Link>;
      })}
      {!matches.length && <View style={simpleStyles.job}>
        <Text style={simpleStyles.sectionTitle}>{allMatches.length ? "No jobs with this filter" : "No matching jobs yet"}</Text>
        <Text style={simpleStyles.body}>{allMatches.length ? "Try all jobs to see more options." : "Try another route or check back for new deliveries."}</Text>
        {allMatches.length ? <Pressable accessibilityRole="button" onPress={() => onFilter("all")} style={simpleStyles.textAction}><Text style={simpleStyles.link}>Show all jobs</Text></Pressable> : <Link href="/trips/new" style={simpleStyles.textAction}>Choose another route →</Link>}
      </View>}
      {!showAll && matches.length > 3 && <Pressable accessibilityRole="button" style={simpleStyles.textAction} onPress={() => setShowAll(true)}><Text style={simpleStyles.link}>Show all {matches.length} jobs</Text></Pressable>}
    </View>
  );
}

function ProfilePanel({
  awaitingReview,
  carrierFocuses: initialCarrierFocuses,
  deliveries,
  firstName,
  loadError,
  onSignOut,
  onStartPayoutSetup,
  payoutAccount,
  payoutBusy,
  payoutError,
  reviews,
  trustProfile,
  verification,
}: {
  awaitingReview?: ReviewableDelivery;
  carrierFocuses: CarrierFocus[];
  deliveries: DeliverySummary[];
  firstName: string;
  loadError: string | null;
  onSignOut: () => void;
  onStartPayoutSetup: () => void;
  payoutAccount: CarrierPayoutAccount | null;
  payoutBusy: boolean;
  payoutError: string | null;
  reviews: CarrierReview[];
  trustProfile: CarrierTrustProfile | null;
  verification: MyCarrierVerification;
}) {
  const insets = useSafeAreaInsets();
  const [carrierFocuses, setCarrierFocuses] = useState<CarrierFocus[]>(
    initialCarrierFocuses,
  );
  const router = useRouter();
  const [focusSaving, setFocusSaving] = useState(false);
  const [focusNotice, setFocusNotice] = useState<string | null>(null);
  const completedDeliveries = deliveries.filter(
    (delivery) =>
      delivery.my_role === "carrier" && delivery.delivery_state === "completed",
  );
  const totalJobSharesCents = completedDeliveries.reduce(
    (sum, delivery) => sum + (delivery.carrier_earning_cents ?? 0),
    0,
  );
  const averageJobCents = completedDeliveries.length
    ? totalJobSharesCents / completedDeliveries.length
    : 0;
  const earliestCompletion = completedDeliveries.reduce<Date | null>(
    (earliest, delivery) => {
      const date = new Date(delivery.updated_at);
      return !earliest || date < earliest ? date : earliest;
    },
    null,
  );
  const activeWeeks = earliestCompletion
    ? Math.max(
        1,
        (Date.now() - earliestCompletion.getTime()) /
          (7 * 24 * 60 * 60 * 1000),
      )
    : 1;
  const averageJobsPerWeek = completedDeliveries.length / activeWeeks;
  const overallRating = reviews.length
    ? reviews.reduce((sum, review) => sum + review.overall_rating, 0) /
      reviews.length
    : 0;
  const verificationStatus =
    verification.verification?.status ?? "not_started";
  const verificationLabel = {
    action_required: "Action required",
    not_started: "Not verified",
    pending: "Under review",
    verified: "Verified",
  }[verificationStatus];
  const payoutLabel =
    payoutAccount?.provider === "stripe"
      ? payoutAccount.payouts_enabled
        ? "Stripe ready"
        : payoutAccount.onboarding_state === "restricted"
          ? "Action required"
          : "Setup in progress"
      : payoutAccount?.payouts_enabled
        ? "Demo payout ready"
        : "Not connected";

  async function saveFocuses() {
    setFocusSaving(true);
    setFocusNotice(null);
    try {
      const saved = await saveMyCarrierFocuses(carrierFocuses);
      setCarrierFocuses(saved.focus_tags);
      setFocusNotice("Focus preferences saved.");
    } catch (caught) {
      setFocusNotice(
        caught instanceof Error ? caught.message : "Could not save focuses",
      );
    } finally {
      setFocusSaving(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.profilePage}
      showsVerticalScrollIndicator={false}
    >
      <View
        style={{ backgroundColor: palette.canvas, height: insets.top }}
      />
      <View style={styles.profileHero}>
        <View style={styles.profileTopBar}>
          <Text style={styles.brand}>ONYA</Text>
          <View style={styles.profileVerified}>
            <Ionicons
              color={palette.brand}
              name={
                verificationStatus === "verified"
                  ? "shield-checkmark"
                  : "shield-outline"
              }
              size={15}
            />
            <Text style={styles.profileVerifiedText}>{verificationLabel}</Text>
          </View>
        </View>
        <Text style={styles.profileLabelBlue}>Your account · Earn</Text>
        <Text style={styles.profileTitle}>{firstName}</Text>
        <Text style={styles.profileRole}>Your trips. Your impact. Good on ya.</Text>
      </View>

      {loadError ? (
        <View accessibilityLiveRegion="polite" style={styles.profileLoadError}>
          <Ionicons color={palette.coral} name="cloud-offline-outline" size={20} />
          <View style={styles.loadErrorCopy}>
            <Text style={styles.loadErrorTitle}>Some account details are unavailable</Text>
            <Text style={styles.loadErrorText}>{loadError}</Text>
          </View>
        </View>
      ) : null}


      <View style={{ paddingHorizontal: 20, marginBottom: 22 }}><AccountJourney /></View>
      <View style={styles.profileHeadlineMetrics}>
        <View style={styles.profileEarnings}>
          <Text style={styles.profileMetricLabel}>A little local love</Text>
          <Text style={styles.profileMetricMeta}>From the people you’ve helped</Text>
        </View>
        <View style={styles.profileRating}>
          <View style={styles.profileRatingValueRow}>
            <Ionicons color={palette.brand} name="star" size={22} />
            <Text style={styles.profileRatingValue}>
              {overallRating ? overallRating.toFixed(1) : "New"}
            </Text>
          </View>
          <Text style={styles.profileMetricLabel}>Overall rating</Text>
          <Text style={styles.profileMetricMeta}>
            {reviews.length} {reviews.length === 1 ? "review" : "reviews"}
          </Text>
        </View>
      </View>

      <View style={styles.trustSection}>
        <View style={styles.performanceHeader}>
          <Text style={styles.performanceTitle}>Experience badges</Text>
          <Text style={styles.performancePeriod}>Not identity verification</Text>
        </View>
        {trustProfile?.earned_badges.length ? (
          <View style={styles.profileBadges}>
            {trustProfile.earned_badges.map((badge) => (
              <View
                key={badge}
                style={[
                  styles.profileBadge,
                  badge === "power_carrier" && styles.profileBadgePower,
                ]}
              >
                <Ionicons
                  color={
                    badge === "power_carrier" ? palette.white : palette.brand
                  }
                  name={
                    badge === "power_carrier"
                      ? "flash"
                      : badge === "cold_chain_verified"
                        ? "snow-outline"
                        : "shield-checkmark-outline"
                  }
                  size={18}
                />
                <Text
                  style={[
                    styles.profileBadgeText,
                    badge === "power_carrier" &&
                      styles.profileBadgeTextPower,
                  ]}
                >
                  {carrierBadgeLabels[badge]}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.trustEmpty}>
            Complete reliable runs and earn strong reviews to unlock trust
            badges.
          </Text>
        )}
        <Text style={styles.trustEvidence}>
          {completedDeliveries.length}{" "}
          completed ·{" "}
          {(
            Number(trustProfile?.completion_rate ?? 0) * 100
          ).toFixed(0)}
          % completion ·{" "}
          {trustProfile?.unresolved_serious_disputes ?? 0} open serious disputes
        </Text>
      </View>

      <Link asChild href="/verification">
        <Pressable accessibilityRole="link" style={styles.verificationPanel}>
          <View style={styles.verificationPanelIcon}>
            <Ionicons
              color={palette.brand}
              name={
                verificationStatus === "verified"
                  ? "shield-checkmark"
                  : "shield-outline"
              }
              size={28}
            />
          </View>
          <View style={styles.verificationPanelCopy}>
            <Text style={styles.verificationPanelLabel}>Carrier verification</Text>
            <Text style={styles.verificationPanelTitle}>{verificationLabel}</Text>
            <Text style={styles.verificationPanelMeta}>
              {verification.documents.length} of 4 checks uploaded
            </Text>
          </View>
          <Ionicons color={palette.black} name="arrow-forward-outline" size={28} />
        </Pressable>
      </Link>

      <View style={styles.payoutPanel}>
        <View style={styles.payoutPanelIcon}>
          <Ionicons
            color={palette.brand}
            name={
              payoutAccount?.payouts_enabled
                ? "wallet"
                : "wallet-outline"
            }
            size={26}
          />
        </View>
        <View style={styles.payoutPanelCopy}>
          <Text style={styles.payoutPanelLabel}>Carrier payouts</Text>
          <Text style={styles.payoutPanelTitle}>{payoutLabel}</Text>
          <Text style={styles.payoutPanelMeta}>
            {payoutAccount?.provider === "stripe"
              ? `${payoutAccount.requirements_due.length} Stripe requirements due`
              : "Test-mode earnings ledger"}
          </Text>
          {payoutError ? (
            <Text style={styles.payoutPanelError}>{payoutError}</Text>
          ) : null}
        </View>
        {paymentProvider === "stripe" ? (
          <Pressable
            accessibilityRole="button"
            disabled={payoutBusy}
            onPress={onStartPayoutSetup}
            style={[
              styles.payoutPanelAction,
              payoutBusy && styles.payoutPanelActionBusy,
            ]}
          >
            {payoutBusy ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <Ionicons
                color={palette.white}
                name="arrow-forward-outline"
                size={23}
              />
            )}
          </Pressable>
        ) : (
          <Ionicons color={palette.black} name="flask-outline" size={24} />
        )}
      </View>

      <Disclosure title="Work preferences" summary="Edit the jobs you prefer">
      <View style={styles.focusPanel}>
        <View style={styles.focusPanelHeader}>
          <View style={styles.focusPanelTitleWrap}>
            <Text style={styles.focusPanelTitle}>Your work focus</Text>
            <Text style={styles.focusPanelHelp}>
              ONYA uses this to tune Find jobs. You can still accept any
              compatible job.
            </Text>
          </View>
          <Ionicons color={palette.brand} name="options-outline" size={23} />
        </View>
        <View style={styles.focusPanelOptions}>
          {CARRIER_FOCUS_OPTIONS.map((option) => {
            const selected = carrierFocuses.includes(option.value);
            return (
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                key={option.value}
                onPress={() => {
                  setFocusNotice(null);
                  setCarrierFocuses((current) => {
                    if (selected) {
                      return current.length === 1
                        ? current
                        : current.filter((focus) => focus !== option.value);
                    }
                    if (current.length >= 3) return current;
                    return [...current, option.value];
                  });
                }}
                style={[
                  styles.focusPanelOption,
                  selected ? styles.focusPanelOptionSelected : null,
                ]}
              >
                <Ionicons
                  color={selected ? palette.white : palette.ink}
                  name={option.icon as keyof typeof Ionicons.glyphMap}
                  size={17}
                />
                <Text
                  style={[
                    styles.focusPanelOptionText,
                    selected ? styles.focusPanelOptionTextSelected : null,
                  ]}
                >
                  {carrierFocusLabels[option.value]}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={focusSaving}
          onPress={() => void saveFocuses()}
          style={styles.focusSaveButton}
        >
          {focusSaving ? (
            <ActivityIndicator color={palette.white} size="small" />
          ) : (
            <Text style={styles.focusSaveText}>Save focus preferences</Text>
          )}
        </Pressable>
        {focusNotice ? <Text style={styles.focusNotice}>{focusNotice}</Text> : null}
      </View>
      </Disclosure>
      <Disclosure title="Job insights" summary="Rates, delivery history and reviews">
      <View style={styles.performanceSection}>
        <View style={styles.performanceHeader}>
          <Text style={styles.performanceTitle}>Your performance</Text>
          <Text style={styles.performancePeriod}>All time</Text>
        </View>
        <View style={styles.performanceGrid}>
          <PerformanceMetric
            label="Average agreed share"
            value={`$${(averageJobCents / 100).toFixed(0)}`}
          />
          <PerformanceMetric
            label="Jobs per week"
            value={averageJobsPerWeek.toFixed(1)}
          />
          <PerformanceMetric
            label="Jobs completed"
            value={String(
              completedDeliveries.length,
            ).padStart(2, "0")}
          />
          <PerformanceMetric
            label="Customer reviews"
            value={String(reviews.length).padStart(2, "0")}
          />
        </View>
      </View>

      <View style={styles.earningsSection}>
        <View style={styles.sectionBand}>
          <Text style={styles.sectionBandTitle}>Recent job shares</Text>
          <Link href={{ pathname: "/activity", params: { mode: "carrier" } }} style={styles.sectionBandAction}>View all</Link>
        </View>
        {completedDeliveries.slice(0, 3).map((delivery) => (
          <View key={delivery.request_id} style={styles.earningRow}>
            <View style={styles.earningIcon}>
              <Ionicons color={palette.brand} name="checkmark" size={19} />
            </View>
            <View style={styles.earningCopy}>
              <Text style={styles.earningName}>
                {delivery.item_name ?? "Delivery"}
              </Text>
              <Text style={styles.earningRoute}>
                {delivery.pickup_town} → {delivery.destination_town}
              </Text>
            </View>
            <Text style={styles.earningAmount}>
              ${((delivery.carrier_earning_cents ?? 0) / 100).toFixed(2)}
            </Text>
          </View>
        ))}
        {completedDeliveries.length === 0 ? (
          <View style={styles.profileEmpty}>
            <Text style={styles.profileEmptyTitle}>No completed jobs yet</Text>
            <Text style={styles.profileEmptyMeta}>
              Completed deliveries will build your job history here. Released earnings are shown in your account totals above.
            </Text>
          </View>
        ) : null}
      </View>

      </Disclosure>
      <Disclosure title="Customer reviews" summary={`${reviews.length} reviews`}>
      <View style={styles.reviewsSection}>
        <View style={styles.sectionBand}>
          <Text style={styles.sectionBandTitle}>Customer reviews</Text>
          <Text style={styles.sectionBandCount}>
            {overallRating ? `${overallRating.toFixed(1)} / 5` : "New"}
          </Text>
        </View>
        {reviews.slice(0, 3).map((review) => (
          <View key={review.id} style={styles.profileReview}>
            <View style={styles.profileReviewStars}>
              {Array.from({ length: 5 }, (_, index) => (
                <Ionicons
                  color={index < review.overall_rating ? palette.brand : palette.outline}
                  key={index}
                  name="star"
                  size={14}
                />
              ))}
            </View>
            <Text style={styles.profileReviewBody}>
              “{review.body ?? "Reliable delivery completed through ONYA."}”
            </Text>
            <View style={styles.profileReviewTags}>
              {review.tags.slice(0, 3).map((tag) => (
                <Text key={tag} style={styles.profileReviewTag}>{tag}</Text>
              ))}
            </View>
          </View>
        ))}
        {reviews.length === 0 ? (
          <View style={styles.profileEmpty}>
            <Text style={styles.profileEmptyTitle}>Your first review is next</Text>
            <Text style={styles.profileEmptyMeta}>
              Ratings publish after both sides review or the blind-review window closes.
            </Text>
          </View>
        ) : null}
      </View>

      </Disclosure>
      {awaitingReview ? (
        <Link
          asChild
          href={{
            pathname: "/reviews/[requestId]",
            params: { requestId: awaitingReview.request_id },
          }}
        >
          <Pressable accessibilityRole="link" style={styles.pendingReviewAction}>
            <View>
              <Text style={styles.pendingReviewLabel}>Your review is due</Text>
              <Text style={styles.pendingReviewName}>
                Rate {awaitingReview.counterpart_name}
              </Text>
            </View>
            <Ionicons color={palette.black} name="arrow-forward-outline" size={28} />
          </Pressable>
        </Link>
      ) : null}

      <Link asChild href="/how-onya-works">
        <Pressable accessibilityRole="link" style={styles.tourPanel}>
          <View style={styles.tourPanelIcon}>
            <Ionicons color={palette.brand} name="compass-outline" size={25} />
          </View>
          <View style={styles.tourPanelCopy}>
            <Text style={styles.tourPanelTitle}>How ONYA works</Text>
            <Text style={styles.tourPanelMeta}>
              Replay the customer, carrier or business guide.
            </Text>
          </View>
          <Ionicons color={palette.ink} name="arrow-forward" size={22} />
        </Pressable>
      </Link>

      <View style={styles.profileActions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/?mode=customer")}
          style={styles.profileAction}
        >
          <Text style={styles.profileActionText}>Switch to sending</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={onSignOut}
          style={styles.signOutAction}
        >
          <Text style={styles.signOutText}>Sign out</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function PerformanceMetric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.performanceMetric}>
      <Text style={styles.performanceValue}>{value}</Text>
      <Text style={styles.performanceLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    alignSelf: "center",
    backgroundColor: "#F6F7F5",
    flex: 1,
    maxWidth: 480,
    width: "100%",
  },
  page: { paddingBottom: 60 },
  calmHome: {
    backgroundColor: palette.canvas,
    paddingBottom: 28,
  },
  calmLoading: {
    alignItems: "center",
    backgroundColor: "#F6F7F5",
    justifyContent: "center",
    minHeight: 620,
  },
  calmHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 18,
  },
  calmBrand: {
    color: palette.black,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 32,
    letterSpacing: -2.4,
  },
  calmAvatar: {
    alignItems: "center",
    backgroundColor: "#CDEEDC",
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  calmAvatarText: {
    color: "#174C38",
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  calmIntro: { paddingHorizontal: 24, paddingBottom: 22, paddingTop: 26 },
  calmTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 34,
    letterSpacing: -1.4,
    lineHeight: 40,
  },
  calmSubtitle: {
    color: "#6E7471",
    fontFamily: "Inter_400Regular",
    fontSize: 17,
    lineHeight: 23,
    marginTop: 8,
  },
  calmMapFrame: {
    height: 180,
    backgroundColor: "#E8ECE8",
    borderRadius: 26,
    marginHorizontal: 16,
    overflow: "hidden",
    position: "relative",
  },
  calmMapBadge: {
    alignItems: "center",
    backgroundColor: palette.black,
    borderRadius: 20,
    flexDirection: "row",
    gap: 6,
    left: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    position: "absolute",
    top: 14,
  },
  calmMapWash: {
    backgroundColor: "rgba(248, 250, 248, 0.16)",
    bottom: 0,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  calmMapBadgeText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  calmDetails: {
    backgroundColor: palette.white,
    borderRadius: 24,
    marginHorizontal: 16,
    marginTop: 14,
    paddingBottom: 34,
    paddingHorizontal: 22,
    paddingTop: 24,
  },
  calmBusiness: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 27,
    letterSpacing: -1,
    lineHeight: 33,
  },
  calmLocationRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    marginTop: 8,
  },
  calmLocation: {
    color: "#6E7471",
    fontFamily: "Inter_400Regular",
    fontSize: 16,
  },
  calmFacts: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 24,
  },
  calmFact: {
    alignItems: "center",
    flexDirection: "row",
    flexShrink: 0,
    gap: 5,
  },
  calmFactDivider: { backgroundColor: "#E4E6E3", height: 34, width: 1 },
  calmFactIconSlot: {
    alignItems: "center",
    height: 30,
    justifyContent: "center",
    width: 30,
  },
  calmFactText: {
    color: "#3F4542",
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 18,
  },
  calmPrimaryAction: {
    alignItems: "center",
    backgroundColor: palette.black,
    borderRadius: 999,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 29,
    minHeight: 60,
  },
  calmPrimaryActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  calmProgressHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 31,
  },
  calmProgressLabel: {
    color: "#4A504D",
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
  calmRouteLink: {
    color: "#184FE8",
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
  },
  calmRouteLinkRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 2,
  },
  calmStepper: {
    alignItems: "center",
    flexDirection: "row",
    marginTop: 18,
    width: "100%",
  },
  calmStepGroup: { alignItems: "center", flex: 1, flexDirection: "row" },
  calmStepGroupLast: { flex: 0 },
  calmStepDot: {
    backgroundColor: "#D9DEDB",
    borderRadius: 7,
    height: 14,
    width: 14,
  },
  calmStepDotReached: { backgroundColor: "#184FE8" },
  calmStepSegment: {
    backgroundColor: "#D9DEDB",
    height: 4,
    flex: 1,
  },
  calmStepSegmentReached: {
    backgroundColor: "#184FE8",
  },
  calmEarnings: {
    alignItems: "center",
    backgroundColor: "#F1F2EF",
    borderRadius: 18,
    flexDirection: "row",
    gap: 10,
    marginTop: 28,
    minHeight: 68,
    paddingHorizontal: 14,
  },
  calmEarningsIcon: {
    alignItems: "center",
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  calmEarningsAmount: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    letterSpacing: -0.3,
  },
  calmEarningsLabel: {
    color: "#7A807D",
    fontFamily: "Inter_400Regular",
    flex: 1,
    fontSize: 16,
  },
  runCockpit: { backgroundColor: palette.white },
  runHero: {
    backgroundColor: palette.cobalt,
    minHeight: 124,
    paddingHorizontal: 16,
    paddingTop: 9,
  },
  runTopBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  runBrand: {
    color: palette.white,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 39,
    letterSpacing: -3,
  },
  runStatusGroup: { alignItems: "center", flexDirection: "row", gap: 10 },
  onTimeBadge: {
    borderColor: palette.white,
    borderWidth: 1,
    justifyContent: "center",
    minHeight: 34,
    paddingHorizontal: 13,
  },
  onTimeText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 2,
  },
  runScanMark: {
    alignItems: "center",
    borderColor: palette.white,
    borderWidth: 1,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  runHeroMeta: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 2,
  },
  runReady: {
    color: palette.white,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 18,
    letterSpacing: -0.7,
  },
  runRoute: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1,
    marginTop: 7,
  },
  progressPanel: {
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    minHeight: 80,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  progressHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  progressLabel: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.6,
  },
  progressValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.9,
  },
  progressFinish: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  progressRail: {
    alignItems: "center",
    flexDirection: "row",
    height: 25,
    marginTop: 4,
  },
  progressStart: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    height: 20,
    width: 20,
  },
  progressLine: {
    backgroundColor: palette.black,
    flex: 1,
    height: 2,
    position: "relative",
  },
  progressDot: {
    backgroundColor: palette.black,
    borderRadius: 7,
    height: 11,
    position: "absolute",
    top: -4,
    width: 11,
  },
  progressEnd: {
    backgroundColor: palette.black,
    height: 20,
    width: 20,
  },
  progressEnds: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: -1,
  },
  progressEndLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
  },
  nextStopPanel: {
    backgroundColor: palette.white,
    minHeight: 201,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  nextStopHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  nextStopEyebrow: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.8,
  },
  pickupHeading: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 34,
    lineHeight: 39,
  },
  nextStopDistance: { alignItems: "flex-end" },
  etaBadge: {
    borderColor: palette.cobalt,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  etaBadgeText: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 1,
  },
  distanceLine: {
    alignItems: "center",
    flexDirection: "row",
    gap: 4,
    marginTop: 5,
  },
  distanceText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.6,
  },
  stopBusinessRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 14,
    marginTop: 7,
  },
  stopIconBox: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    height: 62,
    justifyContent: "center",
    width: 62,
  },
  stopBusinessCopy: { flex: 1 },
  stopItem: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  stopBusiness: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 21,
    lineHeight: 24,
    marginTop: 2,
  },
  stopTown: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1,
  },
  stopFacts: {
    alignItems: "center",
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    marginTop: 9,
    minHeight: 54,
  },
  stopFact: {
    alignItems: "center",
    flex: 1.45,
    flexDirection: "row",
    gap: 7,
  },
  stopFactSmall: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 5,
    justifyContent: "center",
  },
  stopFactDivider: {
    backgroundColor: palette.black,
    height: 31,
    width: StyleSheet.hairlineWidth,
  },
  stopFactLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  stopFactValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.3,
  },
  chilledValue: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  navigateAction: {
    alignItems: "center",
    backgroundColor: palette.coral,
    flexDirection: "row",
    gap: 14,
    justifyContent: "center",
    minHeight: 52,
  },
  navigateActionText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 21,
    letterSpacing: 0.5,
  },
  moneyPanel: {
    backgroundColor: "#D9DDE2",
    minHeight: 96,
    paddingHorizontal: 16,
    paddingTop: 9,
  },
  moneyHeading: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.8,
  },
  moneyGrid: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    paddingBottom: 8,
  },
  moneyColumn: { alignItems: "center", flex: 1 },
  moneyAmount: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 29,
    lineHeight: 31,
  },
  moneyAmountPrimary: { color: palette.cobalt },
  moneyLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.7,
  },
  moneyCaption: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    marginTop: 3,
  },
  moneyDivider: {
    backgroundColor: palette.black,
    height: 51,
    width: StyleSheet.hairlineWidth,
  },
  capacityPanel: {
    backgroundColor: "#C4C9D0",
    minHeight: 116,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  capacityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  capacityLabel: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.7,
  },
  capacityMain: {
    alignItems: "center",
    flexDirection: "row",
    gap: 11,
    marginTop: 4,
  },
  capacityAllocated: {
    alignItems: "baseline",
    flexDirection: "row",
  },
  capacityBig: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 27,
    lineHeight: 30,
  },
  capacityOf: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  capacityBar: {
    backgroundColor: "#E8EBEF",
    borderColor: palette.outline,
    borderWidth: 1,
    flex: 1,
    height: 30,
    overflow: "hidden",
  },
  capacityFill: {
    backgroundColor: palette.cobalt,
    height: "100%",
  },
  capacityCaption: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  capacityDetail: {
    alignItems: "center",
    backgroundColor: "#ADB4BD",
    flexDirection: "row",
    marginHorizontal: -16,
    marginTop: 7,
    minHeight: 42,
    paddingHorizontal: 16,
  },
  capacityDetailItem: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: 5,
    justifyContent: "center",
  },
  capacityDetailText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  capacityDetailBlue: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  capacityDetailDivider: {
    backgroundColor: palette.black,
    height: 24,
    width: StyleSheet.hairlineWidth,
  },
  addOnStrip: {
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    borderTopColor: palette.coral,
    borderTopWidth: 2,
    flexDirection: "row",
    minHeight: 67,
  },
  addOnFlag: {
    backgroundColor: palette.coral,
    justifyContent: "center",
    paddingHorizontal: 13,
    width: 76,
  },
  addOnFlagText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    lineHeight: 23,
  },
  addOnBody: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  addOnTitleRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
  },
  addOnTitle: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  addOnAmount: {
    color: palette.coral,
    fontFamily: "Inter_700Bold",
    fontSize: 23,
  },
  addOnMetaRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 9,
    marginLeft: 35,
    marginTop: 2,
  },
  addOnMeta: {
    alignItems: "center",
    flexDirection: "row",
    gap: 3,
  },
  addOnMetaText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.2,
  },
  addOnView: {
    borderColor: palette.outline,
    borderWidth: 1,
    marginLeft: "auto",
    paddingHorizontal: 13,
    paddingVertical: 2,
  },
  addOnViewText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  safetyRow: {
    alignItems: "center",
    backgroundColor: palette.white,
    flexDirection: "row",
    gap: 11,
    minHeight: 50,
    paddingHorizontal: 16,
  },
  safetyIcon: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    height: 31,
    justifyContent: "center",
    width: 31,
  },
  safetyCopy: { flex: 1 },
  safetyTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  safetyMeta: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    marginTop: 1,
  },
  deliveryWorkspaceLink: {
    alignItems: "center",
    backgroundColor: palette.black,
    minHeight: 42,
    justifyContent: "center",
  },
  deliveryWorkspaceText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 1,
  },
  planRouteFallback: {
    alignItems: "center",
    backgroundColor: palette.black,
    minHeight: 44,
    justifyContent: "center",
  },
  planRouteFallbackText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 1,
  },
  hero: {
    backgroundColor: palette.canvas,
    paddingBottom: 16,
    paddingHorizontal: 24,
    paddingTop: 14,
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
    letterSpacing: -2,
  },
  modeGroup: { alignItems: "center", flexDirection: "row", gap: 9 },
  modeLabel: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
    overflow: "hidden",
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  scanMark: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  runIdentity: { alignItems: "center", flexDirection: "row", gap: 9, marginTop: 3 },
  runLabel: {
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  runNumber: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 20,
    letterSpacing: 0,
  },
  heroTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 35,
    letterSpacing: -1.4,
    lineHeight: 40,
    marginTop: 12,
  },
  heroSubtitle: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 21,
    marginTop: 8,
  },
  planAction: {
    alignItems: "center",
    alignSelf: "flex-end",
    flexDirection: "row",
    gap: 12,
    marginTop: 5,
  },
  planActionText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    letterSpacing: 1.7,
  },
  planActionIcon: {
    alignItems: "center",
    backgroundColor: palette.white,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  signalHeroCard: {
    backgroundColor: palette.brand,
    borderRadius: 16,
    marginTop: 18,
    padding: 20,
  },
  signalHeroTopRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  signalLiveBadge: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: 999,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  signalLiveDot: {
    backgroundColor: palette.brand,
    borderRadius: 4,
    height: 7,
    width: 7,
  },
  signalLiveBadgeText: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
  },
  signalHeroCount: {
    color: palette.surface,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  signalHeroTitle: {
    color: palette.surface,
    fontFamily: "Inter_700Bold",
    fontSize: 31,
    letterSpacing: -1.1,
    lineHeight: 36,
    marginTop: 22,
  },
  signalHeroRouteRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 9,
    marginTop: 8,
  },
  signalHeroRouteTown: {
    color: palette.surface,
    flexShrink: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 17,
  },
  signalHeroBody: {
    color: palette.brandSoft,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 13,
    maxWidth: 380,
  },
  signalHeroAction: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: palette.surface,
    borderRadius: 999,
    flexDirection: "row",
    gap: 9,
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  signalHeroActionText: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  loading: { backgroundColor: palette.white, padding: 40 },
  refreshStatus: {
    alignItems: "center",
    backgroundColor: palette.surface,
    flexDirection: "row",
    gap: 9,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  refreshStatusText: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 13,
  },
  loadError: {
    alignItems: "center",
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
  },
  loadErrorCopy: { flex: 1 },
  loadErrorTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 14,
  },
  loadErrorText: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  loadErrorAction: {
    backgroundColor: palette.ink,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  loadErrorActionText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 12,
  },
  routeBoard: {
    backgroundColor: palette.white,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  routeHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  routeLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 0.8,
  },
  routeDate: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  townRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    justifyContent: "space-between",
    marginTop: 4,
  },
  originTown: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 26,
    lineHeight: 27,
    width: 95,
  },
  destinationTown: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 25,
    textAlign: "right",
  },
  routeRail: {
    alignItems: "center",
    flexDirection: "row",
    height: 22,
    marginTop: 2,
  },
  endpoint: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    height: 20,
    width: 20,
  },
  endpointFilled: { backgroundColor: palette.black, borderWidth: 6 },
  railLine: {
    backgroundColor: palette.black,
    flex: 1,
    height: 3,
    position: "relative",
  },
  timeNode: {
    backgroundColor: palette.black,
    borderRadius: 16,
    height: 12,
    position: "absolute",
    top: -5,
    width: 12,
  },
  timeRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    marginTop: -1,
    paddingHorizontal: 48,
  },
  timeValue: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  routeMetaGrid: {
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    marginTop: 8,
  },
  routeMeta: {
    alignItems: "center",
    borderRightColor: palette.outline,
    borderRightWidth: 1,
    flex: 1,
    flexDirection: "row",
    gap: 8,
    minHeight: 42,
    paddingHorizontal: 8,
  },
  routeMetaText: {
    color: palette.black,
    flexShrink: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  emptyRoute: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    margin: 16,
    padding: 20,
  },
  emptyRouteIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 24,
    height: 48,
    justifyContent: "center",
    marginBottom: 16,
    width: 48,
  },
  condensedHeading: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 24,
  },
  emptyText: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 8,
  },
  routeSetupAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 20,
    minHeight: 52,
    paddingHorizontal: 20,
  },
  routeSetupActionText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 16,
  },
  routeSetupMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
    textAlign: "center",
  },
  reviewStrip: {
    alignItems: "center",
    backgroundColor: palette.coral,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 58,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  reviewCopy: { flex: 1 },
  reviewEyebrow: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
  },
  reviewTitle: {
    color: palette.black,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 16,
    marginTop: 1,
  },
  reviewMeta: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 1,
  },
  activeDeliveryHeader: {
    alignItems: "center",
    backgroundColor: palette.black,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 52,
    paddingHorizontal: 16,
  },
  activeDeliveryTitle: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    letterSpacing: 0.5,
  },
  activeDeliveryCount: {
    color: palette.coral,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  activeDeliveryRow: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 88,
    paddingHorizontal: 16,
  },
  activeDeliveryCopy: { flex: 1 },
  activeDeliveryState: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
  },
  activeDeliveryName: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    marginTop: 2,
  },
  activeDeliveryRoute: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 3,
  },
  signalsDashboard: { backgroundColor: palette.canvas, paddingBottom: 16 },
  signalMetrics: {
    backgroundColor: palette.surface,
    borderRadius: 16,
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 16,
    minHeight: 82,
    overflow: "hidden",
  },
  signalMetricPrimary: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    justifyContent: "center",
    width: 104,
  },
  signalMetric: {
    alignItems: "center",
    borderLeftColor: palette.outline,
    borderLeftWidth: StyleSheet.hairlineWidth,
    flex: 1,
    justifyContent: "center",
  },
  signalMetricNumber: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 34,
    lineHeight: 37,
  },
  signalMetricValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 25,
    lineHeight: 29,
  },
  signalMetricLabel: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
  },
  signalControlBar: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: 16,
    marginTop: 12,
    minHeight: 72,
    paddingHorizontal: 14,
  },
  signalControlTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0,
  },
  signalControlMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
    marginTop: 2,
  },
  signalFilters: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 999,
    borderColor: palette.outline,
    borderWidth: 1,
    flexDirection: "row",
  },
  signalFilter: {
    alignItems: "center",
    borderRightColor: palette.outline,
    borderRightWidth: StyleSheet.hairlineWidth,
    justifyContent: "center",
    borderRadius: 999,
    minHeight: 36,
    paddingHorizontal: 10,
  },
  signalFilterActive: { backgroundColor: palette.ink },
  signalFilterText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
  },
  signalFilterTextActive: { color: palette.white },
  bestSignal: {
    backgroundColor: palette.surface,
    borderColor: palette.brand,
    borderRadius: 16,
    borderWidth: 1,
    marginHorizontal: 16,
    marginTop: 12,
    minHeight: 96,
    padding: 16,
  },
  bestSignalTag: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  bestSignalTagText: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
  },
  bestSignalBody: {
    alignItems: "flex-end",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 7,
  },
  bestSignalCopy: { flex: 1, paddingRight: 12 },
  bestSignalBusiness: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    marginBottom: 6,
  },
  bestSignalBusinessCopy: { flex: 1 },
  bestSignalBusinessLabel: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
  },
  bestSignalBusinessName: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 16,
  },
  bestSignalTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    lineHeight: 24,
  },
  bestSignalRoute: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
    marginTop: 4,
  },
  bestSignalPay: { alignItems: "flex-end" },
  bestSignalJobValue: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
  },
  bestSignalAmount: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 30,
    lineHeight: 32,
  },
  bestSignalOffer: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
    overflow: "hidden",
  },
  bestSignalComparison: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
    marginTop: 4,
  },
  signalListHeader: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 52,
    paddingHorizontal: 20,
  },
  signalListTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0,
  },
  signalListSort: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
  },
  signalHeader: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 60,
    paddingHorizontal: 16,
  },
  signalTitle: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 21,
    letterSpacing: -0.3,
  },
  signalEyebrow: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  filterControl: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    flexDirection: "row",
  },
  filterText: {
    backgroundColor: palette.black,
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  filterIcon: { paddingHorizontal: 7 },
  signalList: { backgroundColor: palette.canvas },
  emptySignals: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 16,
    marginHorizontal: 16,
    padding: 24,
  },
  emptySignalsIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 16,
    height: 46,
    justifyContent: "center",
    marginBottom: 14,
    width: 46,
  },
  emptySignalsTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    textAlign: "center",
  },
  emptySignalsBody: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 340,
    textAlign: "center",
  },
  emptySignalsButton: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginTop: 15,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  emptySignalsButtonText: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  emptySignalsAction: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
    marginTop: 8,
  },
  signalRow: {
    backgroundColor: palette.white,
    borderRadius: 16,
    flexDirection: "row",
    marginBottom: 10,
    marginHorizontal: 16,
    minHeight: 112,
    overflow: "hidden",
  },
  signalIndex: {
    alignItems: "center",
    borderRightColor: palette.outline,
    borderRightWidth: 1,
    justifyContent: "center",
    width: 72,
  },
  recommendedIndex: { backgroundColor: palette.brandSoft },
  signalIndexText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    lineHeight: 32,
  },
  signalMatchScore: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0,
  },
  recommendedText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 3,
  },
  offerSentText: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0,
    marginTop: 4,
  },
  signalBody: { flex: 1 },
  signalTop: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 7,
  },
  jobName: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    lineHeight: 20,
  },
  jobBounty: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 23,
    lineHeight: 26,
  },
  jobBountyBlock: { alignItems: "flex-end" },
  jobOriginalBounty: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  jobOfferComparison: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0,
  },
  jobData: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
    paddingHorizontal: 14,
    paddingBottom: 3,
    paddingTop: 2,
  },
  routeFitLine: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    flexDirection: "row",
    gap: 5,
    minHeight: 24,
    paddingHorizontal: 14,
  },
  routeFitText: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  dataPoint: { alignItems: "center", flexDirection: "row", gap: 5 },
  dataText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.6,
  },
  trustLine: {
    alignItems: "center",
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 6,
    minHeight: 26,
    paddingHorizontal: 14,
  },
  customerName: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
  },
  trustText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  businessLogoFallback: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    justifyContent: "center",
  },
  businessLogoLetter: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    lineHeight: 22,
  },
  dock: {
    backgroundColor: palette.white,
    borderTopColor: "#E4E7E5",
    borderTopWidth: StyleSheet.hairlineWidth,
    bottom: 0,
    flexDirection: "row",
    gap: 4,
    height: 72,
    left: 0,
    position: "absolute",
    right: 0,
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  dockItem: {
    flex: 1,
    position: "relative",
  },
  dockActiveMarker: {
    display: "none",
  },
  dockItemContent: {
    alignItems: "center",
    gap: 4,
    height: 58,
    justifyContent: "center",
  },
  dockItemActive: {
    backgroundColor: palette.brandSoft,
    borderRadius: 22,
  },
  dockLabel: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    letterSpacing: 0,
  },
  dockLabelActive: { color: palette.black, fontFamily: "Inter_600SemiBold" },
  profilePage: { backgroundColor: palette.canvas, paddingBottom: 78 },
  profileHero: {
    backgroundColor: palette.canvas,
    minHeight: 190,
    padding: 20,
  },
  profileLoadError: {
    alignItems: "center",
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 4,
    padding: 14,
  },
  profileTopBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  profileVerified: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  profileVerifiedText: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  profileLabelBlue: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    marginTop: 24,
  },
  profileTitle: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 40,
    letterSpacing: -1.3,
    lineHeight: 46,
    marginTop: 2,
  },
  profileRole: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 5,
  },
  focusPanel: {
    backgroundColor: palette.white,
    borderRadius: 18,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
  },
  focusPanelHeader: {
    alignItems: "flex-start",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  focusPanelTitleWrap: { flex: 1, paddingRight: 12 },
  focusPanelTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
  },
  focusPanelHelp: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  focusPanelOptions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 14 },
  focusPanelOption: {
    alignItems: "center",
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  focusPanelOptionSelected: {
    backgroundColor: palette.cobalt,
    borderColor: palette.cobalt,
  },
  focusPanelOptionText: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  focusPanelOptionTextSelected: { color: palette.white },
  focusSaveButton: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    justifyContent: "center",
    marginTop: 14,
    minHeight: 42,
    paddingHorizontal: 16,
  },
  focusSaveText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  focusNotice: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 8,
  },
  profileHeadlineMetrics: {
    backgroundColor: palette.canvas,
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  profileEarnings: {
    backgroundColor: palette.white,
    borderRadius: 16,
    flex: 1.25,
    justifyContent: "center",
    minHeight: 116,
    paddingHorizontal: 16,
  },
  profileRating: {
    backgroundColor: palette.white,
    borderRadius: 16,
    flex: 1,
    justifyContent: "center",
    minHeight: 116,
    paddingHorizontal: 16,
  },
  profileMetricLabel: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  profileEarningsValue: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 38,
    letterSpacing: -1,
    lineHeight: 43,
  },
  profileMetricMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
  },
  profileRatingValueRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
    marginBottom: 4,
  },
  profileRatingValue: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 32,
    lineHeight: 35,
  },
  trustSection: {
    backgroundColor: palette.white,
    borderRadius: 16,
    margin: 16,
    padding: 16,
  },
  profileBadges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  profileBadge: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  profileBadgePower: { backgroundColor: palette.brand },
  profileBadgeText: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  profileBadgeTextPower: { color: palette.white },
  trustEmpty: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 10,
  },
  trustEvidence: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 12,
  },
  verificationPanel: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 16,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    minHeight: 92,
    padding: 16,
  },
  verificationPanelIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 14,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  verificationPanelCopy: { flex: 1 },
  verificationPanelLabel: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  verificationPanelTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    marginTop: 1,
  },
  verificationPanelMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 2,
  },
  payoutPanel: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 16,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    minHeight: 92,
    padding: 16,
  },
  payoutPanelIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 14,
    height: 52,
    justifyContent: "center",
    width: 52,
  },
  payoutPanelCopy: { flex: 1 },
  payoutPanelLabel: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  payoutPanelTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 19,
    marginTop: 1,
  },
  payoutPanelMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 2,
  },
  payoutPanelError: {
    color: palette.danger,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 15,
    marginTop: 5,
  },
  payoutPanelAction: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  payoutPanelActionBusy: {
    opacity: 0.6,
  },
  performanceSection: {
    backgroundColor: palette.white,
    borderRadius: 16,
    margin: 16,
    padding: 16,
  },
  performanceHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  performanceTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  performancePeriod: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  performanceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  performanceMetric: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 12,
    minHeight: 82,
    padding: 12,
    width: "48.5%",
  },
  performanceValue: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    lineHeight: 31,
  },
  performanceLabel: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 5,
  },
  earningsSection: { backgroundColor: palette.white, borderRadius: 16, marginHorizontal: 16, overflow: "hidden" },
  reviewsSection: { backgroundColor: palette.white, borderRadius: 16, marginHorizontal: 16, marginTop: 16, overflow: "hidden" },
  sectionBand: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 44,
    paddingHorizontal: 16,
  },
  sectionBandTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  sectionBandAction: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  sectionBandCount: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
  },
  earningRow: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    flexDirection: "row",
    gap: 11,
    minHeight: 72,
    paddingHorizontal: 16,
  },
  earningIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 12,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  earningCopy: { flex: 1 },
  earningName: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  earningRoute: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  earningAmount: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
  },
  profileReview: {
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    padding: 16,
  },
  profileReviewStars: { flexDirection: "row", gap: 3 },
  profileReviewBody: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 8,
  },
  profileReviewTags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },
  profileReviewTag: {
    backgroundColor: palette.brandSoft,
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  profileEmpty: { padding: 20 },
  profileEmptyTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  profileEmptyMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  pendingReviewAction: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    margin: 16,
    minHeight: 72,
    paddingHorizontal: 16,
  },
  pendingReviewLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
  },
  pendingReviewName: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    marginTop: 2,
  },
  profileActions: { backgroundColor: palette.canvas, padding: 16 },
  tourPanel: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 14,
    marginHorizontal: 16,
    marginTop: 16,
    minHeight: 82,
    padding: 16,
  },
  tourPanelIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.small,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  tourPanelCopy: { flex: 1, gap: 3 },
  tourPanelTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 16,
  },
  tourPanelMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 13,
    lineHeight: 18,
  },
  profileAction: {
    alignItems: "center",
    backgroundColor: palette.black,
    borderRadius: 14,
    minHeight: 52,
    justifyContent: "center",
  },
  profileActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  signOutAction: {
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  signOutText: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
});
