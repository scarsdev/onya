import { Ionicons } from "@expo/vector-icons";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EdgeToEdgeSafeArea } from "../components/EdgeToEdgeSafeArea";
import { PickupArtwork, type PickupKind } from "../components/HomeDiscovery";
import { deliveryNextStep } from "../lib/deliveryPresentation";
import { listMyDeliveries, type DeliverySummary } from "../lib/deliveries";
import { listMyPendingOffers, withdrawOwnOffer, type PendingCarrierOffer } from "../lib/marketplace";
import { palette, type } from "../lib/theme";

export default function ActivityScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [deliveries, setDeliveries] = useState<DeliverySummary[]>([]);
  const [pendingOffers, setPendingOffers] = useState<PendingCarrierOffer[]>([]);
  const [withdrawingId, setWithdrawingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState<"active" | "history">("active");

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void Promise.all([listMyDeliveries(), listMyPendingOffers()]).then(([nextDeliveries, nextOffers]) => {
      if (!active) return;
      setDeliveries(nextDeliveries);
      setPendingOffers(nextOffers);
      setLoading(false);
    }).catch((caught) => {
      if (!active) return;
      setError(caught instanceof Error ? caught.message : "Could not load activity");
      setLoading(false);
    });
    return () => { active = false; };
  }, [retry]));

  const activeDeliveries = deliveries.filter((delivery) => !["completed", "cancelled", "disputed"].includes(delivery.delivery_state));
  const history = deliveries.filter((delivery) => ["completed", "cancelled", "disputed"].includes(delivery.delivery_state));
  const completed = deliveries.filter((delivery) => delivery.delivery_state === "completed").length;
  const visibleDeliveries = tab === "active" ? activeDeliveries : history;

  async function withdrawOffer(offerId: string) {
    setWithdrawingId(offerId);
    setError(null);
    try {
      await withdrawOwnOffer(offerId);
      setPendingOffers((current) => current.filter((offer) => offer.offer_id !== offerId));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not withdraw offer");
    } finally { setWithdrawingId(null); }
  }

  return <EdgeToEdgeSafeArea bottomColor={palette.surface} extendThroughBottom extendThroughTop topColor={palette.canvas}>
    <ScrollView style={styles.surface} contentContainerStyle={[styles.page, { paddingTop: insets.top + 8 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backAction}><Ionicons color={palette.ink} name="arrow-back" size={22} /></Pressable>
        <Text style={styles.headerTitle}>Your activity</Text>
        <Text style={styles.brand}>ONYA<Text style={styles.brandDot}>.</Text></Text>
      </View>
      <View style={styles.hero}>
        <View style={styles.heroCopy}><Text style={styles.eyebrow}>LITTLE TRIPS. HAPPY HANDOFFS.</Text><Text accessibilityRole="header" style={styles.title}>Good things{`\n`}on the move.</Text><Text style={styles.subtitle}>Follow every pickup, all the way to a “got it!”</Text></View>
        <View style={styles.heroArt}><PickupArtwork kind="parcel" size={100} /><View style={styles.artCheck}><Ionicons name="checkmark" size={18} color={palette.white} /></View></View>
      </View>
      {!loading && !error && completed > 0 ? <View style={styles.celebration}><Ionicons name="sparkles" size={17} color="#986000" /><Text style={styles.celebrationText}>{completed} happy {completed === 1 ? "handoff" : "handoffs"} completed. Good on ya!</Text></View> : null}

      <View accessibilityRole="tablist" style={styles.tabs}>
        {([{ value: "active", label: "On the go", count: activeDeliveries.length + pendingOffers.length }, { value: "history", label: "Past deliveries", count: history.length }] as const).map((option) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === option.value }} onPress={() => setTab(option.value)} key={option.value} style={[styles.tab, tab === option.value && styles.tabSelected]}>
          <Text style={[styles.tabLabel, tab === option.value && styles.tabLabelSelected]}>{option.label}</Text>{!loading ? <Text style={[styles.tabCount, tab === option.value && styles.tabCountSelected]}>{option.count}</Text> : null}
        </Pressable>)}
      </View>
      {loading ? <View accessibilityLabel="Loading your activity" style={styles.loading}><ActivityIndicator color={palette.brand} /><Text style={styles.emptyText}>Finding your latest handoffs…</Text></View> : null}
      {error ? <View accessibilityLiveRegion="polite" style={styles.errorCard}><Ionicons name="cloud-offline-outline" size={24} color={palette.danger} /><Text style={styles.error}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setRetry((value) => value + 1)} style={styles.retry}><Text style={styles.linkText}>Try again</Text></Pressable></View> : null}

      {!loading ? visibleDeliveries.map((delivery) => <DeliveryCard delivery={delivery} key={delivery.request_id} />) : null}
      {!loading && !error && visibleDeliveries.length === 0 ? <View style={styles.emptyPanel}>
        <View style={styles.emptyArt}><PickupArtwork kind={tab === "active" ? "store" : "groceries"} size={85} /></View>
        <Text style={styles.emptyTitle}>{tab === "active" ? "Nothing on the move just now" : "Your story starts here"}</Text>
        <Text style={styles.emptyText}>{tab === "active" ? "Your next pickup will appear here once a courier is booked and payment is protected." : "Completed, cancelled and disputed deliveries will stay here for you to revisit."}</Text>
        <Link asChild href="/requests/new/route?flow=send"><Pressable accessibilityRole="link" style={styles.emptyAction}><Text style={styles.emptyActionText}>Send something</Text><Ionicons name="arrow-forward" color={palette.white} size={18} /></Pressable></Link>
      </View> : null}

      {!loading && tab === "active" && pendingOffers.length > 0 ? <View style={styles.offersSection}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>Waiting for a yes</Text>
        <Text style={styles.emptyText}>Your offers are with the senders. We’ll let you know.</Text>
        {pendingOffers.map((offer) => <View key={offer.offer_id} style={styles.offerCard}>
          <View style={styles.offerHeading}><View style={styles.offerIcon}><Ionicons color={palette.brand} name="time-outline" size={23} /></View><View style={styles.offerBody}><Text style={styles.deliveryName}>{offer.item_name}</Text><Text style={styles.routeText}>{offer.pickup_town} → {offer.destination_town}</Text></View></View>
          <View style={styles.offerFooter}><Text style={styles.offerAmount}>Your offer · ${(offer.amount_cents / 100).toFixed(2)}</Text><Pressable accessibilityLabel={`Withdraw offer for ${offer.item_name}`} accessibilityRole="button" disabled={withdrawingId === offer.offer_id} onPress={() => void withdrawOffer(offer.offer_id)} style={styles.withdrawAction}>{withdrawingId === offer.offer_id ? <ActivityIndicator color={palette.danger} size="small" /> : <Text style={styles.withdrawText}>Withdraw</Text>}</Pressable></View>
        </View>)}
      </View> : null}
    </ScrollView>
  </EdgeToEdgeSafeArea>;
}

const journeySteps = ["Booked", "Picked up", "On the way", "Delivered"];
const deliveryStages: Record<string, { label: string; step: number }> = {
  accepted: { label: "Courier booked", step: 0 },
  ready_for_pickup: { label: "Ready for pickup", step: 0 },
  collected: { label: "Picked up", step: 1 },
  in_transit: { label: "On the way", step: 2 },
  arriving: { label: "Nearly there", step: 2 },
  delivered_pending_confirmation: { label: "Confirm the handoff", step: 2 },
  completed: { label: "Happy handoff", step: 3 },
};

function itemArtwork(name: string): PickupKind {
  if (/grocer|food|produce|vegetable/i.test(name)) return "groceries";
  if (/sofa|chair|furniture|marketplace/i.test(name)) return "marketplace";
  if (/store|hardware|bunnings|shop/i.test(name)) return "store";
  return "parcel";
}

function DeliveryCard({ delivery }: { delivery: DeliverySummary }) {
  const done = delivery.delivery_state === "completed";
  const interrupted = delivery.delivery_state === "cancelled" || delivery.delivery_state === "disputed";
  const stage = deliveryStages[delivery.delivery_state] ?? { label: delivery.delivery_state === "disputed" ? "Needs attention" : delivery.delivery_state === "cancelled" ? "Cancelled" : "Delivery update", step: 0 };
  const value = delivery.my_role === "carrier" ? delivery.carrier_earning_cents : delivery.assigned_amount_cents;
  return <Link asChild href={{ pathname: "/deliveries/[id]", params: { id: delivery.request_id } }}>
    <Pressable accessibilityRole="link" style={styles.deliveryCard}>
      <View style={styles.cardTop}>
        <View style={[styles.statusPill, done && styles.statusDone, interrupted && styles.statusInterrupted]}><Ionicons name={done ? "checkmark-circle" : interrupted ? "alert-circle-outline" : "ellipse"} size={done || interrupted ? 14 : 7} color={done ? palette.success : interrupted ? palette.danger : palette.brand} /><Text style={[styles.statusText, done && styles.doneText, interrupted && styles.interruptedText]}>{stage.label}</Text></View>
        <Text style={styles.roleLabel}>{delivery.my_role === "carrier" ? "EARNING" : "SENDING"}</Text>
      </View>
      <View style={styles.itemHeading}><View style={styles.itemArt}><PickupArtwork kind={itemArtwork(delivery.item_name ?? "")} size={68} /></View><View style={styles.itemCopy}><Text style={styles.deliveryName}>{delivery.item_name ?? "Your delivery"}</Text><Text style={styles.counterpart}>{delivery.my_role === "carrier" ? "Helping" : done ? "Delivered by" : "With"} {delivery.counterpart_name}</Text></View></View>
      <View style={styles.routeBlock}>
        <View style={styles.routeStops}><View style={styles.pickupDot} /><View style={styles.routeLine} /><View style={styles.dropoffDot} /></View>
        <View style={styles.routeCopy}><Text style={styles.routeText}>{delivery.pickup_town}</Text><Text style={styles.routeText}>{delivery.destination_town}</Text></View>
      </View>
      {!interrupted ? <View accessibilityLabel={`Delivery progress: ${stage.label}`} style={styles.journeySteps}>{journeySteps.map((label, index) => <View key={label} style={styles.journeyStep}><View style={[styles.journeyTrack, index <= stage.step && (done ? styles.journeyDone : styles.journeyActive)]} /><Text style={[styles.journeyLabel, index === stage.step && styles.journeyCurrent]}>{label}</Text></View>)}</View> : null}
      <View style={styles.nextStep}><Text style={styles.nextStepText}>{deliveryNextStep(delivery.delivery_state, delivery.my_role)}</Text><Ionicons color={palette.brand} name="arrow-forward" size={21} /></View>
      <View style={styles.cardFooter}><Text style={styles.valueLabel}>{delivery.my_role === "carrier" ? "Agreed share · after fees" : "Original job value"}</Text><Text style={styles.amount}>{value === null ? "—" : `$${((value ?? 0) / 100).toFixed(2)}`}</Text></View>
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: palette.canvas },
  page: { alignSelf: "center", backgroundColor: palette.canvas, maxWidth: 560, paddingHorizontal: 20, paddingBottom: 30, width: "100%", gap: 14 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  backAction: { width: 40, height: 44, justifyContent: "center" },
  headerTitle: { flex: 1, color: palette.ink, fontFamily: type.strong, fontSize: 15 },
  brand: { color: palette.ink, fontFamily: type.display, fontSize: 18, letterSpacing: -0.7 },
  brandDot: { color: palette.brand },
  hero: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#E5EDFF", borderRadius: 25, padding: 18, minHeight: 176 },
  heroCopy: { flex: 1 },
  eyebrow: { color: "#355899", fontFamily: type.strong, fontSize: 8, letterSpacing: 0.7, marginBottom: 9 },
  title: { color: palette.ink, fontFamily: type.display, fontSize: 28, lineHeight: 31, letterSpacing: -1 },
  subtitle: { color: "#4D5E7E", fontFamily: type.body, fontSize: 12, lineHeight: 18, marginTop: 9 },
  heroArt: { width: 96, alignItems: "center" },
  artCheck: { position: "absolute", backgroundColor: palette.success, bottom: 0, right: 0, width: 30, height: 30, borderRadius: 11, justifyContent: "center", alignItems: "center", transform: [{ rotate: "8deg" }] },
  celebration: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#FFF0D9", borderRadius: 13, padding: 12 },
  celebrationText: { flex: 1, color: "#77500C", fontFamily: type.label, fontSize: 12, lineHeight: 17 },
  tabs: { flexDirection: "row", backgroundColor: palette.surfaceMuted, borderRadius: 17, padding: 4, gap: 4 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, borderRadius: 13 },
  tabSelected: { backgroundColor: palette.white },
  tabLabel: { fontFamily: type.label, color: palette.muted, fontSize: 12 },
  tabLabelSelected: { color: palette.brand, fontFamily: type.strong },
  tabCount: { fontFamily: type.strong, color: palette.muted, fontSize: 11 },
  tabCountSelected: { color: palette.brand, backgroundColor: palette.brandSoft, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7 },
  loading: { padding: 30, alignItems: "center", gap: 12 },
  errorCard: { padding: 18, backgroundColor: palette.dangerSoft, borderRadius: 18, gap: 8 },
  error: { color: palette.danger, fontFamily: type.body, fontSize: 13, lineHeight: 19 },
  retry: { minHeight: 44, justifyContent: "center" },
  linkText: { color: palette.brand, fontFamily: type.strong, fontSize: 14 },
  deliveryCard: { backgroundColor: palette.white, borderRadius: 24, padding: 17, gap: 16 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 9, backgroundColor: palette.brandSoft, paddingHorizontal: 8, paddingVertical: 6, flexShrink: 1 },
  statusDone: { backgroundColor: palette.successSoft },
  statusInterrupted: { backgroundColor: palette.dangerSoft },
  statusText: { color: palette.brand, fontFamily: type.strong, fontSize: 10, flexShrink: 1 },
  doneText: { color: palette.success },
  interruptedText: { color: palette.danger },
  roleLabel: { color: palette.muted, fontFamily: type.strong, fontSize: 9, letterSpacing: 1 },
  itemHeading: { flexDirection: "row", gap: 12, alignItems: "center" },
  itemArt: { width: 68, height: 70, backgroundColor: "#FFF5E6", borderRadius: 20, alignItems: "center", justifyContent: "center" },
  itemCopy: { flex: 1, gap: 5 },
  deliveryName: { fontFamily: type.strong, color: palette.ink, fontSize: 18, lineHeight: 23, letterSpacing: -0.3 },
  counterpart: { color: palette.muted, fontFamily: type.body, fontSize: 12, lineHeight: 18 },
  routeBlock: { flexDirection: "row", gap: 10, paddingHorizontal: 3 },
  routeStops: { width: 12, alignItems: "center", paddingVertical: 4 },
  pickupDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: palette.brand },
  routeLine: { width: 2, flex: 1, minHeight: 14, backgroundColor: "#D9E2FA", marginVertical: 3 },
  dropoffDot: { width: 9, height: 9, backgroundColor: palette.success, borderRadius: 3 },
  routeCopy: { flex: 1, gap: 14 },
  routeText: { fontFamily: type.label, color: palette.ink, fontSize: 13, lineHeight: 18 },
  journeySteps: { flexDirection: "row", gap: 5 },
  journeyStep: { flex: 1, gap: 6 },
  journeyTrack: { height: 4, backgroundColor: palette.surfaceMuted, borderRadius: 4 },
  journeyActive: { backgroundColor: palette.brand },
  journeyDone: { backgroundColor: palette.success },
  journeyLabel: { fontFamily: type.body, color: palette.muted, fontSize: 9 },
  journeyCurrent: { color: palette.ink, fontFamily: type.strong },
  nextStep: { backgroundColor: "#F1F5FF", padding: 12, borderRadius: 13, flexDirection: "row", alignItems: "center", gap: 10 },
  nextStepText: { color: palette.brand, fontFamily: type.strong, fontSize: 12, lineHeight: 18, flex: 1 },
  cardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: -3 },
  valueLabel: { color: palette.muted, fontFamily: type.body, fontSize: 11, flex: 1 },
  amount: { color: palette.ink, fontFamily: type.strong, fontSize: 15 },
  pressed: { opacity: 0.8 },
  emptyPanel: { backgroundColor: palette.white, borderRadius: 23, padding: 23, gap: 12, alignItems: "center" },
  emptyArt: { backgroundColor: "#ECF4EE", borderRadius: 27, width: 90, height: 90, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontFamily: type.strong, fontSize: 18, color: palette.ink, textAlign: "center" },
  emptyText: { fontFamily: type.body, color: palette.muted, fontSize: 13, lineHeight: 20 },
  emptyAction: { backgroundColor: palette.brand, borderRadius: 15, minHeight: 48, paddingHorizontal: 17, flexDirection: "row", gap: 15, alignItems: "center", marginTop: 3 },
  emptyActionText: { fontFamily: type.strong, fontSize: 14, color: palette.white },
  sectionTitle: { fontFamily: type.strong, fontSize: 20, color: palette.ink, letterSpacing: -0.4 },
  offersSection: { gap: 12, marginTop: 10 },
  offerCard: { backgroundColor: palette.white, padding: 17, borderRadius: 22, gap: 14 },
  offerHeading: { flexDirection: "row", alignItems: "center", gap: 12 },
  offerIcon: { backgroundColor: palette.brandSoft, borderRadius: 15, height: 44, width: 44, alignItems: "center", justifyContent: "center" },
  offerBody: { flex: 1, gap: 6 },
  offerFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  offerAmount: { fontFamily: type.label, fontSize: 12, color: palette.ink, flex: 1 },
  withdrawAction: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, backgroundColor: palette.dangerSoft, borderRadius: 12 },
  withdrawText: { fontFamily: type.label, color: palette.danger, fontSize: 12 },
});
