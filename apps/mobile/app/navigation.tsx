import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { EdgeToEdgeSafeArea } from "../components/EdgeToEdgeSafeArea";
import { RouteMap } from "../components/RouteMap";
import {
  getCurrentDeliveryLocation,
  getDeliveryRouteGeometry,
  subscribeToDeliveryLocation,
} from "../lib/deliveries";
import type { DeliveryLocation } from "../lib/deliveries";
import type { DeliveryRouteGeometry } from "../lib/requests";
import { palette, radius, shadow, type, typeSize } from "../lib/theme";

type DirectionStep = {
  detail: string;
  distance: string;
  icon: keyof typeof Ionicons.glyphMap;
  instruction: string;
};

const STALE_LOCATION_MS = 2 * 60 * 1000;

export default function NavigationScreen() {
  const params = useLocalSearchParams<{
    destination?: string;
    etaMinutes?: string;
    marketplaceRequestId?: string;
    offerStatus?: string;
    origin?: string;
    pickupAt?: string;
    pickupName?: string;
    requestId?: string;
    tripId?: string;
  }>();
  const [mapLoaded, setMapLoaded] = useState(false);
  const [liveLocation, setLiveLocation] = useState<DeliveryLocation | null>(
    null,
  );
  const [routeGeometry, setRouteGeometry] =
    useState<DeliveryRouteGeometry | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const origin = params.origin ?? "Gold Coast, Australia";
  const destination =
    params.destination ?? "Coastal Seafood Supply, Gold Coast, Australia";
  const pickupName = params.pickupName ?? "Pickup location";
  const etaMinutes = Number(params.etaMinutes);
  const hasLiveEta = Number.isFinite(etaMinutes) && etaMinutes > 0;
  const pickupAt = params.pickupAt ? new Date(params.pickupAt) : null;
  const pickupTime =
    pickupAt && !Number.isNaN(pickupAt.getTime())
      ? new Intl.DateTimeFormat("en-AU", {
          hour: "2-digit",
          hour12: false,
          minute: "2-digit",
        }).format(pickupAt)
      : "CHECK MAP";
  const directionSteps: DirectionStep[] = [
    {
      detail: "Use the live route shown in the ONYA map.",
      distance: "LIVE",
      icon: "navigate-outline",
      instruction: `Drive toward ${pickupName}`,
    },
    {
      detail: "Check the handoff notes before entering the pickup site.",
      distance: "ON SITE",
      icon: "document-text-outline",
      instruction: "Confirm the pickup entrance",
    },
    {
      detail: destination,
      distance: "ARRIVE",
      icon: "flag-outline",
      instruction: `Arrive at ${pickupName}`,
    },
  ];
  const capturedAt = liveLocation
    ? new Date(liveLocation.captured_at).getTime()
    : null;
  const locationAge =
    capturedAt != null && Number.isFinite(capturedAt)
      ? Math.max(0, clock - capturedAt)
      : null;
  const isLocationStale =
    liveLocation != null &&
    (locationAge == null || locationAge > STALE_LOCATION_MS);
  const hasFreshLocation = liveLocation != null && !isLocationStale;
  const isLocationUnavailable =
    params.requestId != null && !hasFreshLocation;
  const routeOrigin = hasFreshLocation
    ? `${liveLocation.latitude},${liveLocation.longitude}`
    : origin;
  const embedUrl = useMemo(
    () =>
      `https://maps.google.com/maps?saddr=${encodeURIComponent(origin)}` +
      `&daddr=${encodeURIComponent(destination)}&dirflg=d&output=embed`,
    [destination, origin],
  );
  const googleMapsUrl = useMemo(
    () =>
      `https://www.google.com/maps/dir/?api=1` +
      `&origin=${encodeURIComponent(routeOrigin)}` +
      `&destination=${encodeURIComponent(destination)}` +
      "&travelmode=driving",
    [destination, routeOrigin],
  );

  useEffect(() => {
    setMapLoaded(false);
  }, [embedUrl]);

  useEffect(() => {
    if (!params.requestId) return;
    let active = true;
    void getCurrentDeliveryLocation(params.requestId)
      .then((location) => {
        if (active) setLiveLocation(location);
      })
      .catch(() => {
        if (active) setLiveLocation(null);
      });
    const unsubscribe = subscribeToDeliveryLocation(
      params.requestId,
      setLiveLocation,
    );
    const interval = setInterval(() => setClock(Date.now()), 30_000);
    return () => {
      active = false;
      clearInterval(interval);
      unsubscribe();
    };
  }, [params.requestId]);

  useEffect(() => {
    const requestId = params.requestId ?? params.marketplaceRequestId;
    if (!requestId) return;
    let active = true;
    setRouteGeometry(null);
    void getDeliveryRouteGeometry(requestId)
      .then((geometry) => {
        if (active) setRouteGeometry(geometry);
      })
      .catch(() => {
        if (active) setRouteGeometry(null);
      });
    return () => {
      active = false;
    };
  }, [params.marketplaceRequestId, params.requestId]);

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.surface}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.screen}>
        <ScrollView
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 28, paddingTop: 6 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.topBar}>
            <Pressable
              accessibilityLabel="Back to run"
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.backAction}
            >
              <Ionicons color={palette.ink} name="arrow-back-outline" size={22} />
              <Text style={styles.backText}>Run</Text>
            </Pressable>
            <Text style={styles.brand}>ONYA</Text>
          </View>

          <View style={styles.hero}>
            <View style={styles.heroStatusRow}>
              <View
                style={[
                  styles.liveBadge,
                  isLocationUnavailable ? styles.liveBadgeWaiting : null,
                ]}
              >
                <View
                  style={[
                    styles.liveDot,
                    isLocationUnavailable ? styles.liveDotStale : null,
                  ]}
                />
                <Text
                  style={[
                    styles.liveBadgeText,
                    isLocationUnavailable
                      ? styles.liveBadgeTextWaiting
                      : null,
                  ]}
                >
                  {isLocationUnavailable ? "Location waiting" : "Map live"}
                </Text>
              </View>
              <View style={styles.etaPill}>
                <Ionicons color={palette.muted} name="time-outline" size={18} />
                <Text style={styles.etaValue}>
                  {hasLiveEta ? `${etaMinutes} min` : "ETA pending"}
                </Text>
              </View>
            </View>
            <Text style={styles.navigationTitle}>Pickup route</Text>
            <Text style={styles.pickupName}>{pickupName}</Text>
            <Text style={styles.destination} numberOfLines={2}>
              {destination}
            </Text>
          </View>

          <View style={styles.mapCard}>
            <View style={styles.mapFrame}>
              {!mapLoaded ? (
                <View style={styles.mapLoading}>
                  <ActivityIndicator color={palette.brand} />
                  <Text style={styles.mapLoadingText}>Loading route</Text>
                </View>
              ) : null}
              <RouteMap
                currentLocation={
                  hasFreshLocation && liveLocation
                    ? {
                        latitude: liveLocation.latitude,
                        longitude: liveLocation.longitude,
                      }
                    : null
                }
                geometry={routeGeometry}
                onLoad={() => setMapLoaded(true)}
                title={`ONYA route from ${origin} to ${destination}`}
                url={embedUrl}
              />
              <View style={styles.mapStatus}>
                <Ionicons color={palette.ink} name="navigate" size={17} />
                <Text style={styles.mapStatusText}>
                  {isLocationUnavailable
                    ? "Planned route · waiting for location"
                    : "Live ONYA route"}
                </Text>
              </View>
            </View>

            <View style={styles.routeSummary}>
              <View style={styles.routeSummaryCell}>
                <Text style={styles.routeSummaryLabel}>Arrival</Text>
                <Text style={styles.routeSummaryValue}>{pickupTime}</Text>
              </View>
              <View style={styles.routeSummaryDivider} />
              <View style={styles.routeSummaryCell}>
                <Text style={styles.routeSummaryLabel}>Travel time</Text>
                <Text style={styles.routeSummaryValue}>
                  {hasLiveEta ? `${etaMinutes} min` : "Pending"}
                </Text>
              </View>
              <View style={styles.routeSummaryDivider} />
              <View style={styles.routeSummaryCell}>
                <Text style={styles.routeSummaryLabel}>Route</Text>
                <Text style={styles.routeSummaryValue}>
                  {isLocationUnavailable ? "Planned" : "Live"}
                </Text>
              </View>
            </View>
          </View>

          {params.requestId ? (
            <View
              style={[
                styles.trackingPanel,
                isLocationStale ? styles.trackingPanelStale : null,
              ]}
            >
              <View
                style={[
                  styles.trackingIcon,
                  isLocationStale ? styles.trackingIconStale : null,
                ]}
              >
                <Ionicons
                  color={isLocationStale ? palette.danger : palette.brand}
                  name={isLocationStale ? "warning-outline" : "radio-outline"}
                  size={22}
                />
              </View>
              <View style={styles.trackingCopy}>
                <Text style={styles.trackingTitle}>
                  {!liveLocation
                    ? "Waiting for carrier location"
                    : isLocationStale
                      ? "Location update needed"
                      : "Carrier position is live"}
                </Text>
                <Text style={styles.trackingMeta}>
                  {!liveLocation
                    ? "The route will update when location sharing starts."
                    : isLocationStale
                      ? "The previous position expired, so the planned pickup route is shown."
                      : `${relativeTime(liveLocation.captured_at)} · accuracy ${
                          liveLocation.accuracy_m == null
                            ? "pending"
                            : `${Math.round(liveLocation.accuracy_m)} m`
                        }`}
                </Text>
              </View>
            </View>
          ) : null}

          <View style={styles.stepsHeader}>
            <Text style={styles.stepsTitle}>Pickup checklist</Text>
            <Text style={styles.stepsMeta}>Three things before collection</Text>
          </View>
          <View style={styles.stepsList}>
            {directionSteps.map((step, index) => (
              <View key={step.instruction} style={styles.step}>
                <View style={styles.stepIndex}>
                  <Text style={styles.stepIndexText}>{index + 1}</Text>
                </View>
                <View style={styles.stepIcon}>
                  <Ionicons color={palette.ink} name={step.icon} size={22} />
                </View>
                <View style={styles.stepCopy}>
                  <Text style={styles.stepInstruction}>{step.instruction}</Text>
                  <Text style={styles.stepDetail}>{step.detail}</Text>
                </View>
                <Text style={styles.stepDistance}>{step.distance}</Text>
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(googleMapsUrl)}
            style={({ pressed }) => [
              styles.openMapsAction,
              pressed ? styles.openMapsActionPressed : null,
            ]}
          >
            <Ionicons color={palette.white} name="map-outline" size={22} />
            <Text style={styles.openMapsText}>Open in Google Maps</Text>
            <Ionicons color={palette.white} name="open-outline" size={19} />
          </Pressable>

          {params.requestId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/deliveries/[id]",
                  params: { id: params.requestId ?? "" },
                })
              }
              style={styles.workspaceAction}
            >
              <Text style={styles.workspaceActionText}>Open delivery workspace</Text>
              <Ionicons color={palette.ink} name="arrow-forward" size={19} />
            </Pressable>
          ) : params.marketplaceRequestId && params.tripId ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/marketplace/[id]",
                  params: {
                    id: params.marketplaceRequestId ?? "",
                    tripId: params.tripId ?? "",
                  },
                })
              }
              style={styles.workspaceAction}
            >
              <Text style={styles.workspaceActionText}>
                {params.offerStatus === "pending"
                  ? "View offer status"
                  : "View pickup job"}
              </Text>
              <Ionicons color={palette.ink} name="arrow-forward" size={19} />
            </Pressable>
          ) : null}
        </ScrollView>
      </View>
    </EdgeToEdgeSafeArea>
  );
}

function relativeTime(value: string) {
  const seconds = Math.max(
    0,
    Math.round((Date.now() - new Date(value).getTime()) / 1000),
  );
  if (seconds < 15) return "updated just now";
  if (seconds < 60) return `updated ${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  return `updated ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: palette.canvas,
    flex: 1,
  },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 560,
    paddingHorizontal: 16,
    width: "100%",
  },
  topBar: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 60,
  },
  backAction: {
    alignItems: "center",
    flexDirection: "row",
    gap: 7,
    minHeight: 44,
  },
  backText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.title,
    letterSpacing: -0.5,
  },
  hero: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    padding: 20,
    ...shadow.card,
  },
  heroStatusRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "space-between",
  },
  liveBadge: {
    alignItems: "center",
    backgroundColor: palette.successSoft,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  liveBadgeWaiting: { backgroundColor: palette.dangerSoft },
  liveDot: {
    backgroundColor: palette.success,
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  liveDotStale: { backgroundColor: palette.danger },
  liveBadgeText: {
    color: palette.success,
    fontFamily: type.label,
    fontSize: 12,
  },
  liveBadgeTextWaiting: { color: palette.danger },
  etaPill: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  navigationTitle: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    letterSpacing: -0.8,
    lineHeight: 38,
    marginTop: 18,
  },
  etaValue: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 13,
  },
  pickupName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 16,
    marginTop: 10,
  },
  destination: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  mapCard: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginTop: 12,
    overflow: "hidden",
    ...shadow.card,
  },
  mapFrame: {
    backgroundColor: palette.surfaceMuted,
    height: 300,
    overflow: "hidden",
    position: "relative",
  },
  mapLoading: {
    alignItems: "center",
    bottom: 0,
    gap: 10,
    justifyContent: "center",
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  mapLoadingText: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 13,
  },
  mapStatus: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.pill,
    bottom: 12,
    flexDirection: "row",
    gap: 7,
    left: 12,
    maxWidth: "86%",
    paddingHorizontal: 12,
    paddingVertical: 9,
    position: "absolute",
  },
  mapStatusText: {
    color: palette.ink,
    flexShrink: 1,
    fontFamily: type.label,
    fontSize: 12,
  },
  routeSummary: {
    alignItems: "stretch",
    backgroundColor: palette.white,
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 16,
  },
  routeSummaryCell: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 6,
  },
  routeSummaryDivider: {
    backgroundColor: palette.outline,
    width: StyleSheet.hairlineWidth,
  },
  routeSummaryLabel: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
  },
  routeSummaryValue: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 15,
    marginTop: 4,
  },
  trackingPanel: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 12,
    marginTop: 12,
    minHeight: 84,
    padding: 14,
  },
  trackingPanelStale: { backgroundColor: palette.dangerSoft },
  trackingIcon: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  trackingIconStale: { backgroundColor: palette.white },
  trackingCopy: { flex: 1 },
  trackingTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 15,
  },
  trackingMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  stepsHeader: {
    marginTop: 26,
  },
  stepsTitle: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.title,
    letterSpacing: -0.4,
  },
  stepsMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    marginTop: 4,
  },
  stepsList: {
    gap: 10,
    marginTop: 12,
  },
  step: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    flexDirection: "row",
    minHeight: 88,
    padding: 12,
  },
  stepIndex: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 14,
    height: 28,
    justifyContent: "center",
    width: 28,
  },
  stepIndexText: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 12,
  },
  stepIcon: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: 20,
    height: 44,
    justifyContent: "center",
    marginLeft: 10,
    width: 44,
  },
  stepCopy: { flex: 1, minWidth: 0, paddingHorizontal: 12 },
  stepInstruction: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 15,
    lineHeight: 20,
  },
  stepDetail: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  stepDistance: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 11,
  },
  openMapsAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 18,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  openMapsActionPressed: { backgroundColor: palette.accentPressed },
  openMapsText: {
    color: palette.white,
    flex: 1,
    fontFamily: type.strong,
    fontSize: 15,
    textAlign: "center",
  },
  workspaceAction: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    minHeight: 50,
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  workspaceActionText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 14,
  },
});
