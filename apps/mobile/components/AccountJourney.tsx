import { Ionicons } from "@expo/vector-icons";
import { ACCOUNT_MILESTONES, type AccountProgress } from "@onya/shared";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { getMyAccountProgress } from "../lib/accountProgress";
import { palette, type } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";

const money = (cents: number) => new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(cents / 100);
type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** The same lifetime totals follow a person when they switch between Send and Earn. */
export function AccountJourney() {
  const { session } = useAuth();
  const [progress, setProgress] = useState<AccountProgress | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const userId = session?.user.id;
  useFocusEffect(useCallback(() => {
    if (!userId) return;
    const controller = new AbortController();
    setProgress(null);
    setError(false);
    void getMyAccountProgress(controller.signal).then((result) => {
      if (!controller.signal.aborted) setProgress(result);
    }).catch((caught: unknown) => {
      if (__DEV__ && !controller.signal.aborted) console.warn("Account stats unavailable:", caught instanceof Error ? caught.message : (caught as { message?: string })?.message ?? "Unknown data error");
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [userId, retry]));

  if (error) return <View style={styles.message}>
    <Ionicons name="cloud-offline-outline" size={28} color={palette.brand} />
    <Text style={styles.sectionTitle}>Your stats need another moment</Text>
    <Text style={styles.note}>We couldn’t load your totals. Your account tools are still available below.</Text>
    <Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retry}><Text style={styles.link}>Try again</Text></Pressable>
  </View>;
  if (!progress) return <View accessibilityLabel="Loading your account stats" style={styles.message}><ActivityIndicator color={palette.brand} /><Text style={styles.note}>Adding up your ONYA story…</Text></View>;

  const remaining = progress.nextMilestone ? progress.nextMilestone.deliveries - progress.completed : 0;
  return <View style={styles.journey}>
    <View style={styles.levelCard}>
      <View style={styles.levelTop}>
        <View style={styles.levelCopy}>
          <Text style={styles.eyebrow}>YOUR ONYA JOURNEY</Text>
          <Text style={styles.levelTitle}>{progress.milestone.name}</Text>
          <Text style={styles.levelBody}>{progress.completed ? `${progress.completed} ${progress.completed === 1 ? "delivery" : "deliveries"} completed. Good on ya!` : "Every great local story starts with one delivery."}</Text>
        </View>
        <View style={styles.trophy}><Ionicons name={progress.completed ? "trophy" : "sparkles"} color="#986000" size={33} /></View>
      </View>
      <View accessibilityRole="progressbar" accessibilityLabel="Progress to next delivery milestone" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress.progress * 100) }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${Math.round(progress.progress * 100)}%` }]} /></View>
      <Text style={styles.levelNext}>{progress.nextMilestone ? `${remaining} more to ${progress.nextMilestone.name}` : "All milestones unlocked. Keep the good going."}</Text>
    </View>

    <View style={styles.sectionHeading}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>Your impact, all time</Text>
      {progress.demo ? <Text style={styles.demo}>Demo activity</Text> : null}
    </View>
    <View style={styles.moneyRow}>
      <MoneyStat label="Earned" value={money(progress.earnedCents)} detail="Released · after fees" icon="wallet-outline" green />
      <MoneyStat label="Spent" value={money(progress.spentCents)} detail="Settled · after refunds" icon="bag-handle-outline" />
    </View>
    {progress.protectedCents > 0 ? <Text style={styles.note}>{money(progress.protectedCents)} currently protected for active deliveries, not included in spent.</Text> : null}
    <View style={styles.statGrid}>
      <CountStat label="Pickups" detail="Verified collections" value={progress.pickups} icon="cube-outline" background="#FFF0D9" />
      <CountStat label="Delivered" detail="By you" value={progress.delivered} icon="checkmark-done-outline" background="#E6F4EE" />
      <CountStat label="Sent" detail="Completed for you" value={progress.sent} icon="paper-plane-outline" background="#E8EDFF" />
      <CountStat label="ONYA points" detail="100 per completed job" value={progress.points} icon="sparkles-outline" background="#F4E8F1" />
    </View>
    <View style={styles.distanceCard}>
      <View style={styles.distanceIcon}><Ionicons name="navigate-outline" size={25} color={palette.brand} /></View>
      <View style={styles.distanceCopy}>
        <Text style={styles.statLabel}>Estimated route km</Text>
        <Text style={styles.note}>{progress.knownRoutes ? `${progress.knownRoutes} of ${progress.delivered} completed courier routes` : "Available when a completed courier route has distance data"}</Text>
      </View>
      <Text style={styles.distanceValue}>{progress.routeKilometres === null ? "—" : progress.routeKilometres.toLocaleString("en-AU", { maximumFractionDigits: 1 })}</Text>
    </View>
    <Text style={styles.finePrint}>Route estimates, not GPS kilometres driven. Points celebrate progress and have no cash value.{progress.demo ? " Demo payments are not real earnings or spending." : ""}</Text>

    <View style={styles.badgesCard}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>Little wins. Big ONYA energy.</Text>
      <View style={styles.badges}>
        {ACCOUNT_MILESTONES.filter((milestone) => milestone.deliveries > 0).map((milestone) => {
          const unlocked = progress.completed >= milestone.deliveries;
          return <View key={milestone.deliveries} accessible accessibilityLabel={`${milestone.name}, ${milestone.deliveries} deliveries, ${unlocked ? "unlocked" : "locked"}`} style={styles.badge}>
            <View style={[styles.badgeCircle, unlocked && styles.badgeUnlocked]}><Ionicons name={unlocked ? "ribbon" : "lock-closed-outline"} size={21} color={unlocked ? "#986000" : palette.muted} /></View>
            <Text style={styles.badgeNumber}>{milestone.deliveries}</Text>
            <Text style={styles.badgeLabel}>{milestone.name}</Text>
          </View>;
        })}
      </View>
      <Link asChild href="/activity"><Pressable accessibilityRole="link" style={styles.activityLink}><Text style={styles.link}>See your delivery story</Text><Ionicons name="arrow-forward" color={palette.brand} size={19} /></Pressable></Link>
    </View>
  </View>;
}

function MoneyStat({ label, value, detail, icon, green }: { label: string; value: string; detail: string; icon: IconName; green?: boolean }) {
  const [valueWidth, setValueWidth] = useState(0);
  // React Native Web does not auto-fit text. Keep complete amounts readable there too.
  const fontSize = valueWidth ? Math.max(14, Math.min(28, valueWidth / (value.length * 0.66))) : 28;
  return <View style={[styles.moneyCard, green ? styles.moneyGreen : styles.moneyWarm]}>
    <View style={styles.moneyHeading}><Ionicons name={icon} color={green ? palette.success : "#8B5824"} size={20} /><Text style={styles.statLabel}>{label}</Text></View>
    <Text onLayout={(event) => setValueWidth(event.nativeEvent.layout.width)} style={[styles.moneyValue, { fontSize }]}>{value}</Text>
    <Text style={styles.moneyDetail}>{detail}</Text>
  </View>;
}

function CountStat({ label, detail, value, icon, background }: { label: string; detail: string; value: number; icon: IconName; background: string }) {
  return <View style={styles.statCard}>
    <View style={[styles.statIcon, { backgroundColor: background }]}><Ionicons name={icon} size={21} color={palette.ink} /></View>
    <Text style={styles.count}>{value.toLocaleString("en-AU")}</Text>
    <Text style={styles.statLabel}>{label}</Text>
    <Text style={styles.statDetail}>{detail}</Text>
  </View>;
}

const styles = StyleSheet.create({
  journey: { gap: 12 },
  message: { backgroundColor: palette.white, borderRadius: 22, padding: 24, gap: 12, alignItems: "center" },
  retry: { minHeight: 44, justifyContent: "center" },
  levelCard: { backgroundColor: palette.brand, borderRadius: 24, padding: 20, gap: 10 },
  levelTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  levelCopy: { flex: 1 },
  eyebrow: { color: "#DDE6FF", fontFamily: type.strong, fontSize: 10, letterSpacing: 1.1, marginBottom: 6 },
  levelTitle: { color: palette.white, fontFamily: type.display, fontSize: 25, letterSpacing: -0.7 },
  levelBody: { color: "#E4EBFF", fontFamily: type.body, fontSize: 13, lineHeight: 19, marginTop: 5 },
  trophy: { backgroundColor: "#FFDB86", width: 62, height: 68, borderRadius: 22, justifyContent: "center", alignItems: "center", transform: [{ rotate: "8deg" }] },
  progressTrack: { height: 7, backgroundColor: "#1741C1", borderRadius: 9, overflow: "hidden", marginTop: 4 },
  progressFill: { height: "100%", borderRadius: 9, backgroundColor: "#FFDB86" },
  levelNext: { color: palette.white, fontFamily: type.label, fontSize: 12 },
  sectionHeading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 12 },
  sectionTitle: { fontFamily: type.strong, fontSize: 18, letterSpacing: -0.4, color: palette.ink },
  demo: { fontFamily: type.label, color: "#775000", backgroundColor: "#FFF0D3", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 8, fontSize: 11 },
  moneyRow: { flexDirection: "row", gap: 10 },
  moneyCard: { flex: 1, minWidth: 0, borderRadius: 20, padding: 15, gap: 8 },
  moneyGreen: { backgroundColor: "#E3F2E9" },
  moneyWarm: { backgroundColor: "#FFF0DC" },
  moneyHeading: { flexDirection: "row", alignItems: "center", gap: 7 },
  moneyValue: { fontFamily: type.display, color: palette.ink, fontSize: 28, letterSpacing: -1 },
  moneyDetail: { fontFamily: type.body, color: palette.muted, fontSize: 11, lineHeight: 16 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  statCard: { flexBasis: "46%", flexGrow: 1, backgroundColor: palette.white, borderRadius: 20, padding: 15 },
  statIcon: { width: 34, height: 34, borderRadius: 12, justifyContent: "center", alignItems: "center", position: "absolute", right: 13, top: 13 },
  count: { color: palette.ink, fontFamily: type.display, fontSize: 26, letterSpacing: -0.6, paddingRight: 35, marginBottom: 7 },
  statLabel: { color: palette.ink, fontFamily: type.strong, fontSize: 14 },
  statDetail: { color: palette.muted, fontFamily: type.body, fontSize: 11, lineHeight: 16, marginTop: 3 },
  distanceCard: { backgroundColor: palette.white, borderRadius: 20, padding: 15, flexDirection: "row", gap: 11, alignItems: "center" },
  distanceIcon: { backgroundColor: palette.brandSoft, width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  distanceCopy: { flex: 1, gap: 4 },
  distanceValue: { color: palette.ink, fontFamily: type.display, fontSize: 24, maxWidth: "36%" },
  note: { color: palette.muted, fontFamily: type.body, fontSize: 12, lineHeight: 18 },
  finePrint: { color: palette.muted, fontFamily: type.body, fontSize: 11, lineHeight: 16, paddingHorizontal: 3 },
  badgesCard: { backgroundColor: palette.white, borderRadius: 22, padding: 18, marginTop: 5 },
  badges: { flexDirection: "row", gap: 5, marginTop: 20 },
  badge: { flex: 1, alignItems: "center", gap: 4 },
  badgeCircle: { width: 39, height: 44, borderRadius: 15, backgroundColor: palette.surfaceMuted, alignItems: "center", justifyContent: "center", marginBottom: 3 },
  badgeUnlocked: { backgroundColor: "#FFDF96" },
  badgeNumber: { color: palette.ink, fontFamily: type.strong, fontSize: 13 },
  badgeLabel: { color: palette.muted, fontFamily: type.body, fontSize: 9, lineHeight: 13, textAlign: "center" },
  activityLink: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48, marginTop: 15, borderTopWidth: 1, borderTopColor: palette.canvas, paddingTop: 10 },
  link: { color: palette.brand, fontFamily: type.strong, fontSize: 13 },
});
