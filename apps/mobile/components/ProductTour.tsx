import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import type { ProductTourPath } from "../lib/productTour";
import { palette, radius, space, type, typeSize } from "../lib/theme";
import {
  TourScreenPreview,
  type TourPreviewVariant,
} from "./TourScreenPreview";

type IconName = keyof typeof Ionicons.glyphMap;

type TourStep = {
  body: string;
  icon: IconName;
  points: Array<{ icon: IconName; label: string }>;
  preview: TourPreviewVariant;
  title: string;
};

type PathOption = {
  action: string;
  description: string;
  destination: "/business-runs" | "/requests/new" | "/trips/new";
  icon: IconName;
  label: string;
  steps: TourStep[];
};

const paths: Record<ProductTourPath, PathOption> = {
  customer: {
    action: "Post my first delivery",
    description: "Send something safely with a trusted carrier already going that way.",
    destination: "/requests/new",
    icon: "cube-outline",
    label: "Send a delivery",
    steps: [
      {
        body: "Tell ONYA what is moving, where it needs to go and when it will be ready.",
        icon: "create-outline",
        points: [
          { icon: "location-outline", label: "Choose the pickup and destination" },
          { icon: "time-outline", label: "Set the handover window" },
        ],
        preview: "customer-post",
        title: "Post the job",
      },
      {
        body: "Compare the carrier’s route, trust record and offer before choosing anyone.",
        icon: "git-compare-outline",
        points: [
          { icon: "map-outline", label: "See how the job fits their run" },
          { icon: "star-outline", label: "Check ratings and completed jobs" },
        ],
        preview: "customer-choose",
        title: "Choose with confidence",
      },
      {
        body: "Payment stays protected while you follow pickup, movement and delivery evidence.",
        icon: "shield-checkmark-outline",
        points: [
          { icon: "navigate-outline", label: "Track the live delivery" },
          { icon: "checkmark-circle-outline", label: "Confirm and review at the end" },
        ],
        preview: "customer-track",
        title: "Pay, track and review",
      },
    ],
  },
  carrier: {
    action: "Plan my first run",
    description: "Earn from the regional trip you are already making.",
    destination: "/trips/new",
    icon: "car-outline",
    label: "Carry on my run",
    steps: [
      {
        body: "Add when and where you are going, your return trip and how flexible your corridor is.",
        icon: "map-outline",
        points: [
          { icon: "calendar-outline", label: "Set your departure and return" },
          { icon: "options-outline", label: "Choose towns and detour flexibility" },
        ],
        preview: "carrier-plan",
        title: "Tell ONYA your run",
      },
      {
        body: "ONYA surfaces worthwhile pickups along your route, including weight and cold-chain needs.",
        icon: "search-outline",
        points: [
          { icon: "cash-outline", label: "See job value before offering" },
          { icon: "snow-outline", label: "Check weight and temperature" },
        ],
        preview: "carrier-find",
        title: "Find jobs that fit",
      },
      {
        body: "Use the delivery workspace for navigation, messages and handover proof. Earnings follow completion.",
        icon: "checkmark-done-outline",
        points: [
          { icon: "camera-outline", label: "Capture pickup and delivery evidence" },
          { icon: "wallet-outline", label: "Follow protected earnings and payout" },
        ],
        preview: "carrier-deliver",
        title: "Deliver and get paid",
      },
    ],
  },
  business: {
    action: "Open business runs",
    description: "Make repeat supplier and replenishment routes easier to manage.",
    destination: "/business-runs",
    icon: "business-outline",
    label: "Manage business runs",
    steps: [
      {
        body: "Save a regular supplier, route and delivery setup once instead of rebuilding every job.",
        icon: "repeat-outline",
        points: [
          { icon: "storefront-outline", label: "Keep supplier and handover details" },
          { icon: "map-outline", label: "Reuse the complete route" },
        ],
        preview: "business-save",
        title: "Save the regular run",
      },
      {
        body: "Schedule the rhythm, review each draft and publish the next delivery when it is ready.",
        icon: "calendar-outline",
        points: [
          { icon: "notifications-outline", label: "See what needs action" },
          { icon: "paper-plane-outline", label: "Review and post in one flow" },
        ],
        preview: "business-schedule",
        title: "Schedule with control",
      },
      {
        body: "Keep repeat jobs, team access, protected payments and carrier performance together.",
        icon: "people-outline",
        points: [
          { icon: "people-circle-outline", label: "Manage team permissions" },
          { icon: "receipt-outline", label: "Follow jobs and billing" },
        ],
        preview: "business-control",
        title: "Run the whole operation",
      },
    ],
  },
};

export type ProductTourResult = {
  destination: PathOption["destination"] | "/";
  path: ProductTourPath | null;
  skipped: boolean;
};

export function ProductTour({
  onFinish,
}: {
  onFinish: (result: ProductTourResult) => void | Promise<void>;
}) {
  const [path, setPath] = useState<ProductTourPath | null>(null);
  const [step, setStep] = useState(0);
  const option = path ? paths[path] : null;
  const current = option?.steps[step];

  function choosePath(nextPath: ProductTourPath) {
    setPath(nextPath);
    setStep(0);
  }

  function goBack() {
    if (step > 0) {
      setStep((value) => value - 1);
      return;
    }
    setPath(null);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.shell}>
        <View style={styles.topBar}>
          <Text style={styles.brand}>ONYA</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void onFinish({ destination: "/", path, skipped: true })}
            style={styles.skipButton}
          >
            <Text style={styles.skipText}>Skip tour</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
        >
          {!option || !current ? (
            <>
              <View style={styles.introIcon}>
                <Ionicons color={palette.brand} name="git-network-outline" size={30} />
              </View>
              <Text style={styles.title}>How will you use ONYA?</Text>
              <Text style={styles.introBody}>
                Choose a path for a quick, practical guide. You can come back and
                explore another path at any time.
              </Text>
              <View style={styles.pathList}>
                {(Object.entries(paths) as Array<[ProductTourPath, PathOption]>).map(
                  ([key, item]) => (
                    <Pressable
                      accessibilityRole="button"
                      key={key}
                      onPress={() => choosePath(key)}
                      style={({ pressed }) => [
                        styles.pathRow,
                        pressed ? styles.pressed : null,
                      ]}
                    >
                      <View style={styles.pathIcon}>
                        <Ionicons color={palette.ink} name={item.icon} size={25} />
                      </View>
                      <View style={styles.pathCopy}>
                        <Text style={styles.pathTitle}>{item.label}</Text>
                        <Text style={styles.pathDescription}>{item.description}</Text>
                      </View>
                      <Ionicons color={palette.ink} name="arrow-forward" size={21} />
                    </Pressable>
                  ),
                )}
              </View>
              <Text style={styles.timeNote}>About one minute</Text>
            </>
          ) : (
            <>
              <View style={styles.progressRow}>
                {option.steps.map((_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.progressSegment,
                      index <= step ? styles.progressSegmentActive : null,
                    ]}
                  />
                ))}
              </View>
              <Text style={styles.stepLabel}>
                {option.label} · Step {step + 1} of {option.steps.length}
              </Text>
              <View style={styles.featureIcon}>
                <Ionicons color={palette.brand} name={current.icon} size={36} />
              </View>
              <Text style={styles.title}>{current.title}</Text>
              <Text style={styles.stepBody}>{current.body}</Text>
              <View style={styles.screenPreview}>
                <View style={styles.screenPreviewBar}>
                  <View style={styles.screenPreviewDot} />
                  <Text style={styles.screenPreviewLabel}>What you’ll see in ONYA</Text>
                </View>
                <TourScreenPreview variant={current.preview} />
              </View>
              <View style={styles.pointList}>
                {current.points.map((point) => (
                  <View key={point.label} style={styles.pointRow}>
                    <View style={styles.pointIcon}>
                      <Ionicons color={palette.ink} name={point.icon} size={21} />
                    </View>
                    <Text style={styles.pointText}>{point.label}</Text>
                    <Ionicons color={palette.success} name="checkmark-circle" size={21} />
                  </View>
                ))}
              </View>
              <View style={styles.flowPreview}>
                <View style={styles.flowNodeActive} />
                <View style={styles.flowLine} />
                <View style={step >= 1 ? styles.flowNodeActive : styles.flowNode} />
                <View style={styles.flowLine} />
                <View style={step >= 2 ? styles.flowNodeActive : styles.flowNode} />
              </View>
            </>
          )}
        </ScrollView>

        {option && current ? (
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={goBack} style={styles.backButton}>
              <Ionicons color={palette.ink} name="arrow-back" size={21} />
              <Text style={styles.backText}>Back</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (step < option.steps.length - 1) {
                  setStep((value) => value + 1);
                  return;
                }
                void onFinish({
                  destination: option.destination,
                  path,
                  skipped: false,
                });
              }}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryText}>
                {step === option.steps.length - 1 ? option.action : "Continue"}
              </Text>
              <Ionicons color={palette.white} name="arrow-forward" size={21} />
            </Pressable>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  shell: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    maxWidth: 560,
    width: "100%",
  },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingTop: space.md,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 28,
    letterSpacing: -1.2,
  },
  skipButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: space.sm },
  skipText: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.meta },
  content: { flexGrow: 1, paddingHorizontal: space.xl, paddingBottom: space.xxl, paddingTop: 40 },
  introIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 58,
    justifyContent: "center",
    marginBottom: space.xl,
    width: 58,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 36,
    letterSpacing: -1.3,
    lineHeight: 42,
    maxWidth: 460,
  },
  introBody: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.body,
    lineHeight: 24,
    marginTop: space.md,
    maxWidth: 500,
  },
  pathList: { gap: space.md, marginTop: space.xxl },
  pathRow: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: space.md,
    minHeight: 92,
    padding: space.lg,
  },
  pressed: { opacity: 0.68 },
  pathIcon: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.small,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  pathCopy: { flex: 1, gap: 3 },
  pathTitle: { color: palette.ink, fontFamily: type.strong, fontSize: typeSize.body },
  pathDescription: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.meta, lineHeight: 19 },
  timeNote: { color: palette.muted, fontFamily: type.body, fontSize: typeSize.meta, marginTop: space.xl, textAlign: "center" },
  progressRow: { flexDirection: "row", gap: space.sm, marginBottom: space.lg },
  progressSegment: { backgroundColor: palette.outline, borderRadius: radius.pill, flex: 1, height: 5 },
  progressSegmentActive: { backgroundColor: palette.brand },
  stepLabel: { color: palette.muted, fontFamily: type.label, fontSize: typeSize.meta, marginBottom: space.xxl },
  featureIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 72,
    justifyContent: "center",
    marginBottom: space.xl,
    width: 72,
  },
  stepBody: { color: palette.muted, fontFamily: type.body, fontSize: 18, lineHeight: 27, marginTop: space.md, maxWidth: 500 },
  screenPreview: {
    backgroundColor: palette.surface,
    borderRadius: radius.medium,
    marginTop: space.xl,
    overflow: "hidden",
  },
  screenPreviewBar: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    flexDirection: "row",
    gap: space.sm,
    minHeight: 34,
    paddingHorizontal: space.md,
  },
  screenPreviewDot: {
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    height: 7,
    width: 7,
  },
  screenPreviewLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  pointList: { backgroundColor: palette.surface, borderRadius: radius.medium, marginTop: space.lg, overflow: "hidden" },
  pointRow: { alignItems: "center", flexDirection: "row", gap: space.md, minHeight: 68, paddingHorizontal: space.lg },
  pointIcon: { alignItems: "center", backgroundColor: palette.surfaceMuted, borderRadius: radius.small, height: 40, justifyContent: "center", width: 40 },
  pointText: { color: palette.ink, flex: 1, fontFamily: type.label, fontSize: typeSize.body },
  flowPreview: { alignItems: "center", flexDirection: "row", marginTop: space.xl, paddingHorizontal: space.xl },
  flowLine: { backgroundColor: palette.outline, flex: 1, height: 2 },
  flowNode: { backgroundColor: palette.surface, borderColor: palette.outline, borderRadius: radius.pill, borderWidth: 2, height: 16, width: 16 },
  flowNodeActive: { backgroundColor: palette.brand, borderRadius: radius.pill, height: 16, width: 16 },
  actions: { backgroundColor: palette.canvas, flexDirection: "row", gap: space.md, padding: space.xl, paddingTop: space.sm },
  backButton: { alignItems: "center", borderColor: palette.outline, borderRadius: radius.pill, borderWidth: 1, flexDirection: "row", gap: space.sm, justifyContent: "center", minHeight: 54, paddingHorizontal: space.lg },
  backText: { color: palette.ink, fontFamily: type.label, fontSize: typeSize.body },
  primaryButton: { alignItems: "center", backgroundColor: palette.brand, borderRadius: radius.pill, flex: 1, flexDirection: "row", gap: space.sm, justifyContent: "center", minHeight: 54, paddingHorizontal: space.lg },
  primaryText: { color: palette.white, fontFamily: type.strong, fontSize: typeSize.body, textAlign: "center" },
});
