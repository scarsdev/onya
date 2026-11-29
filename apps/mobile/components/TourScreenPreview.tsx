import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { palette, radius, space, type } from "../lib/theme";

export type TourPreviewVariant =
  | "business-control"
  | "business-save"
  | "business-schedule"
  | "carrier-deliver"
  | "carrier-find"
  | "carrier-plan"
  | "customer-choose"
  | "customer-post"
  | "customer-track";

function PreviewHeader({ detail, title }: { detail: string; title: string }) {
  return (
    <View style={styles.headerRow}>
      <Text style={styles.headerTitle}>{title}</Text>
      <Text style={styles.headerDetail}>{detail}</Text>
    </View>
  );
}

function RouteRow({ destination, origin }: { destination: string; origin: string }) {
  return (
    <View style={styles.routeRow}>
      <View style={styles.routePlace}>
        <View style={styles.blueDot} />
        <Text style={styles.routeText}>{origin}</Text>
      </View>
      <Ionicons color={palette.muted} name="arrow-forward" size={16} />
      <View style={[styles.routePlace, styles.routePlaceEnd]}>
        <View style={styles.inkDot} />
        <Text style={styles.routeText}>{destination}</Text>
      </View>
    </View>
  );
}

function Field({ children, label }: { children: ReactNode; label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text numberOfLines={1} style={styles.fieldValue}>
        {children}
      </Text>
    </View>
  );
}

function CustomerPostPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="Step 1 of 4" title="Post a request" />
      <Text style={styles.screenTitle}>What needs collecting?</Text>
      <Field label="ITEM">Restaurant seafood order</Field>
      <View style={styles.inlineFields}>
        <Field label="WEIGHT">24 kg</Field>
        <Field label="HANDLING">Chilled 0–5°C</Field>
      </View>
      <RouteRow destination="Yamba" origin="Surfers Paradise" />
    </View>
  );
}

function CustomerChoosePreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="2 offers" title="Choose your carrier" />
      <View style={styles.successStrip}>
        <Ionicons color={palette.success} name="checkmark-circle" size={16} />
        <Text style={styles.successText}>Verified carriers matched to your route</Text>
      </View>
      <View style={styles.carrierRow}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>J</Text>
        </View>
        <View style={styles.grow}>
          <Text style={styles.rowTitle}>Jade Wilson</Text>
          <Text style={styles.rowMeta}>4.9 ★ · 31 completed jobs</Text>
          <Text style={styles.fitLabel}>Best route fit · Small van</Text>
        </View>
        <Text style={styles.price}>$80</Text>
      </View>
      <View style={styles.primaryMiniButton}>
        <Text style={styles.primaryMiniText}>Choose Jade</Text>
      </View>
    </View>
  );
}

function CustomerTrackPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="Arrives 4:10 pm" title="On the way" />
      <View style={styles.map}>
        <View style={[styles.mapRoad, styles.mapRoadOne]} />
        <View style={[styles.mapRoad, styles.mapRoadTwo]} />
        <View style={[styles.routeLine, styles.routeLineOne]} />
        <View style={[styles.routeLine, styles.routeLineTwo]} />
        <View style={styles.mapOrigin}>
          <Text style={styles.mapPinText}>A</Text>
        </View>
        <View style={styles.mapDestination}>
          <Text style={styles.mapPinText}>B</Text>
        </View>
      </View>
      <View style={styles.progressLabels}>
        <Text style={styles.progressDone}>Paid</Text>
        <Text style={styles.progressDone}>Picked up</Text>
        <Text style={styles.progressCurrent}>On route</Text>
        <Text style={styles.progressLater}>Delivered</Text>
      </View>
    </View>
  );
}

function CarrierPlanPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="Tomorrow · 2:30 pm" title="Plan your run" />
      <View style={styles.routeCard}>
        <View style={styles.stopRow}>
          <View style={styles.stopMarker}><Text style={styles.stopMarkerText}>A</Text></View>
          <View><Text style={styles.rowMeta}>Leaving from</Text><Text style={styles.rowTitle}>Yamba</Text></View>
          <Text style={styles.postcode}>2464</Text>
        </View>
        <View style={styles.stopRule} />
        <View style={styles.stopRow}>
          <View style={styles.stopMarker}><Text style={styles.stopMarkerText}>B</Text></View>
          <View><Text style={styles.rowMeta}>Heading to</Text><Text style={styles.rowTitle}>Southport</Text></View>
          <Text style={styles.postcode}>4215</Text>
        </View>
      </View>
      <View style={styles.returnRow}>
        <View><Text style={styles.rowTitle}>Return run</Text><Text style={styles.rowMeta}>Southport → Yamba · 5:30 pm</Text></View>
        <View style={styles.toggleOn}><View style={styles.toggleKnob} /></View>
      </View>
    </View>
  );
}

function CarrierFindPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="3 matches" title="Jobs that fit your run" />
      <View style={styles.jobCard}>
        <View style={styles.jobTopRow}>
          <View style={styles.coldBadge}><Ionicons color={palette.ink} name="snow-outline" size={16} /></View>
          <View style={styles.grow}>
            <Text style={styles.rowTitle}>Restaurant chilled order</Text>
            <Text style={styles.rowMeta}>Ballina → Burleigh Heads</Text>
          </View>
          <Text style={styles.price}>$86</Text>
        </View>
        <View style={styles.jobFacts}>
          <Text style={styles.fact}>+7 min</Text>
          <Text style={styles.fact}>24 kg</Text>
          <Text style={styles.fact}>0–5°C</Text>
        </View>
      </View>
      <View style={styles.matchStrip}>
        <Ionicons color={palette.brand} name="navigate-circle" size={18} />
        <Text style={styles.matchText}>Fits your Yamba → Southport corridor</Text>
      </View>
    </View>
  );
}

function CarrierDeliverPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="$71.10 protected" title="Delivery workspace" />
      <View style={styles.workspaceProgress}>
        <View style={styles.workspaceStepDone} />
        <View style={styles.workspaceLineDone} />
        <View style={styles.workspaceStepCurrent} />
        <View style={styles.workspaceLine} />
        <View style={styles.workspaceStep} />
      </View>
      <View style={styles.progressLabels}>
        <Text style={styles.progressDone}>Paid</Text>
        <Text style={styles.progressCurrent}>Pickup</Text>
        <Text style={styles.progressLater}>Delivered</Text>
      </View>
      <View style={styles.proofRow}>
        <View style={styles.proofIcon}><Ionicons color={palette.brand} name="camera-outline" size={20} /></View>
        <View style={styles.grow}><Text style={styles.rowTitle}>Pickup proof saved</Text><Text style={styles.rowMeta}>Photo · 3.5°C · 3:42 pm</Text></View>
        <Ionicons color={palette.success} name="checkmark-circle" size={20} />
      </View>
      <View style={styles.primaryMiniButton}><Text style={styles.primaryMiniText}>Navigate to delivery</Text></View>
    </View>
  );
}

function BusinessSavePreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="Repeat weekly" title="Business run" />
      <View style={styles.businessRun}>
        <View style={styles.businessIcon}><Ionicons color={palette.brand} name="repeat" size={20} /></View>
        <View style={styles.grow}>
          <Text style={styles.rowTitle}>Pantry + packaging top-up</Text>
          <Text style={styles.rowMeta}>Brisbane → Murwillumbah</Text>
          <Text style={styles.fitLabel}>Tuesdays · 9:30 am</Text>
        </View>
        <Ionicons color={palette.success} name="checkmark-circle" size={21} />
      </View>
      <View style={styles.savedStrip}><Text style={styles.savedText}>Supplier, route and handover saved</Text></View>
    </View>
  );
}

function BusinessSchedulePreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="2 ready" title="This week" />
      <View style={styles.weekRow}>
        {[
          ["MON", "3"], ["TUE", "4"], ["WED", "5"], ["THU", "6"], ["FRI", "7"],
        ].map(([day, date], index) => (
          <View key={day} style={[styles.day, index === 1 ? styles.dayActive : null]}>
            <Text style={[styles.dayName, index === 1 ? styles.dayTextActive : null]}>{day}</Text>
            <Text style={[styles.dayDate, index === 1 ? styles.dayTextActive : null]}>{date}</Text>
          </View>
        ))}
      </View>
      <View style={styles.actionRun}>
        <View style={styles.dateTile}><Text style={styles.dateTileDay}>TUE</Text><Text style={styles.dateTileNumber}>4</Text></View>
        <View style={styles.grow}><Text style={styles.fitLabel}>Draft ready</Text><Text style={styles.rowTitle}>Pantry top-up</Text><Text style={styles.rowMeta}>Review before publishing</Text></View>
      </View>
      <View style={styles.primaryMiniButton}><Text style={styles.primaryMiniText}>Review & post</Text></View>
    </View>
  );
}

function BusinessControlPreview() {
  return (
    <View style={styles.screen}>
      <PreviewHeader detail="Northern Table" title="Business overview" />
      <View style={styles.metricsRow}>
        <View style={styles.metric}><Text style={styles.metricValue}>4</Text><Text style={styles.metricLabel}>Repeat runs</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>4.9</Text><Text style={styles.metricLabel}>Carrier rating</Text></View>
        <View style={styles.metric}><Text style={styles.metricValue}>3</Text><Text style={styles.metricLabel}>Team members</Text></View>
      </View>
      <View style={styles.controlRow}>
        <View style={styles.proofIcon}><Ionicons color={palette.ink} name="shield-checkmark-outline" size={20} /></View>
        <View style={styles.grow}><Text style={styles.rowTitle}>Protected payments</Text><Text style={styles.rowMeta}>All active runs covered</Text></View>
        <Text style={styles.statusGood}>Healthy</Text>
      </View>
      <View style={styles.controlRow}>
        <View style={styles.proofIcon}><Ionicons color={palette.ink} name="people-outline" size={20} /></View>
        <View style={styles.grow}><Text style={styles.rowTitle}>Team access</Text><Text style={styles.rowMeta}>Roles and billing permissions</Text></View>
        <Ionicons color={palette.muted} name="chevron-forward" size={18} />
      </View>
    </View>
  );
}

export function TourScreenPreview({ variant }: { variant: TourPreviewVariant }) {
  switch (variant) {
    case "customer-post": return <CustomerPostPreview />;
    case "customer-choose": return <CustomerChoosePreview />;
    case "customer-track": return <CustomerTrackPreview />;
    case "carrier-plan": return <CarrierPlanPreview />;
    case "carrier-find": return <CarrierFindPreview />;
    case "carrier-deliver": return <CarrierDeliverPreview />;
    case "business-save": return <BusinessSavePreview />;
    case "business-schedule": return <BusinessSchedulePreview />;
    case "business-control": return <BusinessControlPreview />;
  }
}

const styles = StyleSheet.create({
  screen: { backgroundColor: palette.canvas, gap: space.sm, minHeight: 230, padding: space.md },
  headerRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
  headerTitle: { color: palette.ink, fontFamily: type.strong, fontSize: 15 },
  headerDetail: { color: palette.muted, fontFamily: type.label, fontSize: 11 },
  screenTitle: { color: palette.ink, fontFamily: type.display, fontSize: 20, letterSpacing: -0.4, marginTop: 2 },
  field: { backgroundColor: palette.surface, borderRadius: radius.small, flex: 1, gap: 2, minHeight: 48, paddingHorizontal: space.md, paddingVertical: space.sm },
  fieldLabel: { color: palette.muted, fontFamily: type.label, fontSize: 9 },
  fieldValue: { color: palette.ink, fontFamily: type.label, fontSize: 13 },
  inlineFields: { flexDirection: "row", gap: space.sm },
  routeRow: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", justifyContent: "space-between", minHeight: 48, paddingHorizontal: space.md },
  routePlace: { alignItems: "center", flexDirection: "row", gap: 6 },
  routePlaceEnd: { justifyContent: "flex-end" },
  routeText: { color: palette.ink, fontFamily: type.label, fontSize: 11 },
  blueDot: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 8, width: 8 },
  inkDot: { backgroundColor: palette.ink, borderRadius: radius.pill, height: 8, width: 8 },
  successStrip: { alignItems: "center", backgroundColor: palette.successSoft, borderRadius: radius.small, flexDirection: "row", gap: 6, minHeight: 34, paddingHorizontal: space.sm },
  successText: { color: palette.success, flex: 1, fontFamily: type.label, fontSize: 10 },
  carrierRow: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", gap: space.sm, minHeight: 94, padding: space.md },
  avatar: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.pill, height: 42, justifyContent: "center", width: 42 },
  avatarText: { color: palette.brand, fontFamily: type.strong, fontSize: 17 },
  grow: { flex: 1 },
  rowTitle: { color: palette.ink, fontFamily: type.strong, fontSize: 13 },
  rowMeta: { color: palette.muted, fontFamily: type.body, fontSize: 10, marginTop: 2 },
  fitLabel: { color: palette.brand, fontFamily: type.label, fontSize: 10, marginTop: 5 },
  price: { color: palette.brand, fontFamily: type.display, fontSize: 20 },
  primaryMiniButton: { alignItems: "center", backgroundColor: palette.brand, borderRadius: radius.pill, justifyContent: "center", minHeight: 35, paddingHorizontal: space.md },
  primaryMiniText: { color: palette.white, fontFamily: type.strong, fontSize: 11 },
  map: { backgroundColor: "#E7EAE6", borderRadius: radius.small, height: 130, overflow: "hidden", position: "relative" },
  mapRoad: { backgroundColor: palette.white, height: 10, position: "absolute", width: 290 },
  mapRoadOne: { left: -20, top: 54, transform: [{ rotate: "10deg" }] },
  mapRoadTwo: { left: 110, top: 60, transform: [{ rotate: "-54deg" }] },
  routeLine: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 6, position: "absolute" },
  routeLineOne: { left: 62, top: 72, transform: [{ rotate: "18deg" }], width: 122 },
  routeLineTwo: { left: 154, top: 54, transform: [{ rotate: "-52deg" }], width: 86 },
  mapOrigin: { alignItems: "center", backgroundColor: palette.brand, borderColor: palette.white, borderRadius: radius.pill, borderWidth: 3, bottom: 22, height: 30, justifyContent: "center", left: 48, position: "absolute", width: 30 },
  mapDestination: { alignItems: "center", backgroundColor: palette.ink, borderColor: palette.white, borderRadius: radius.pill, borderWidth: 3, height: 30, justifyContent: "center", position: "absolute", right: 57, top: 19, width: 30 },
  mapPinText: { color: palette.white, fontFamily: type.strong, fontSize: 11 },
  progressLabels: { flexDirection: "row", justifyContent: "space-between" },
  progressDone: { color: palette.success, fontFamily: type.label, fontSize: 9 },
  progressCurrent: { color: palette.brand, fontFamily: type.label, fontSize: 9 },
  progressLater: { color: palette.muted, fontFamily: type.label, fontSize: 9 },
  routeCard: { backgroundColor: palette.surface, borderRadius: radius.small, padding: space.md },
  stopRow: { alignItems: "center", flexDirection: "row", gap: space.sm },
  stopMarker: { alignItems: "center", backgroundColor: palette.ink, borderRadius: radius.pill, height: 26, justifyContent: "center", width: 26 },
  stopMarkerText: { color: palette.white, fontFamily: type.strong, fontSize: 10 },
  stopRule: { backgroundColor: palette.outline, height: 18, marginLeft: 12, width: 2 },
  postcode: { color: palette.ink, fontFamily: type.strong, fontSize: 12, marginLeft: "auto" },
  returnRow: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", justifyContent: "space-between", minHeight: 52, paddingHorizontal: space.md },
  toggleOn: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 24, justifyContent: "center", padding: 3, width: 42 },
  toggleKnob: { alignSelf: "flex-end", backgroundColor: palette.white, borderRadius: radius.pill, height: 18, width: 18 },
  jobCard: { backgroundColor: palette.surface, borderRadius: radius.small, gap: space.md, padding: space.md },
  jobTopRow: { alignItems: "center", flexDirection: "row", gap: space.sm },
  coldBadge: { alignItems: "center", backgroundColor: palette.surfaceMuted, borderRadius: radius.small, height: 38, justifyContent: "center", width: 38 },
  jobFacts: { flexDirection: "row", gap: space.sm },
  fact: { backgroundColor: palette.surfaceMuted, borderRadius: radius.pill, color: palette.ink, fontFamily: type.label, fontSize: 9, overflow: "hidden", paddingHorizontal: space.sm, paddingVertical: 5 },
  matchStrip: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.small, flexDirection: "row", gap: space.sm, minHeight: 38, paddingHorizontal: space.md },
  matchText: { color: palette.brand, fontFamily: type.label, fontSize: 10 },
  workspaceProgress: { alignItems: "center", flexDirection: "row", marginTop: space.sm, paddingHorizontal: space.md },
  workspaceStep: { backgroundColor: palette.surface, borderColor: palette.outline, borderRadius: radius.pill, borderWidth: 2, height: 14, width: 14 },
  workspaceStepDone: { backgroundColor: palette.success, borderRadius: radius.pill, height: 14, width: 14 },
  workspaceStepCurrent: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 16, width: 16 },
  workspaceLine: { backgroundColor: palette.outline, flex: 1, height: 3 },
  workspaceLineDone: { backgroundColor: palette.success, flex: 1, height: 3 },
  proofRow: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", gap: space.sm, minHeight: 62, padding: space.md },
  proofIcon: { alignItems: "center", backgroundColor: palette.surfaceMuted, borderRadius: radius.small, height: 38, justifyContent: "center", width: 38 },
  businessRun: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", gap: space.sm, minHeight: 90, padding: space.md },
  businessIcon: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.small, height: 42, justifyContent: "center", width: 42 },
  savedStrip: { alignItems: "center", backgroundColor: palette.successSoft, borderRadius: radius.small, justifyContent: "center", minHeight: 38 },
  savedText: { color: palette.success, fontFamily: type.label, fontSize: 10 },
  weekRow: { flexDirection: "row", gap: 5 },
  day: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flex: 1, gap: 2, paddingVertical: space.sm },
  dayActive: { backgroundColor: palette.ink },
  dayName: { color: palette.muted, fontFamily: type.label, fontSize: 8 },
  dayDate: { color: palette.ink, fontFamily: type.strong, fontSize: 13 },
  dayTextActive: { color: palette.white },
  actionRun: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", gap: space.sm, padding: space.sm },
  dateTile: { alignItems: "center", backgroundColor: palette.brandSoft, borderRadius: radius.small, height: 52, justifyContent: "center", width: 48 },
  dateTileDay: { color: palette.brand, fontFamily: type.label, fontSize: 8 },
  dateTileNumber: { color: palette.ink, fontFamily: type.strong, fontSize: 17 },
  metricsRow: { flexDirection: "row", gap: space.sm },
  metric: { backgroundColor: palette.surface, borderRadius: radius.small, flex: 1, gap: 2, padding: space.sm },
  metricValue: { color: palette.ink, fontFamily: type.display, fontSize: 19 },
  metricLabel: { color: palette.muted, fontFamily: type.label, fontSize: 8 },
  controlRow: { alignItems: "center", backgroundColor: palette.surface, borderRadius: radius.small, flexDirection: "row", gap: space.sm, minHeight: 56, padding: space.sm },
  statusGood: { color: palette.success, fontFamily: type.label, fontSize: 10 },
});
