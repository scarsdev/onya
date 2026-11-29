import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { palette } from "../lib/theme";

const policies = [
  {
    title: "TERMS OF USE",
    body: "Use ONYA only for lawful collection and delivery requests. Describe goods accurately, keep handoff details current, and follow all applicable transport and safety requirements.",
  },
  {
    title: "PRIVACY",
    body: "Public marketplace listings show towns and handling needs only. Exact addresses and contact details are restricted to the selected customer and carrier after protected payment.",
  },
  {
    title: "PROHIBITED ITEMS",
    body: "Do not post dangerous goods, weapons, illicit substances, cash, live animals, or items that require an approval not enabled for the pilot. Consumer alcohol delivery is disabled.",
  },
  {
    title: "PILOT SERVICES",
    body: "This build uses Stripe test mode, not live charges. During an active assigned delivery, the carrier can share device location with the customer and ONYA operations; tracking stops when the delivery closes. Push delivery requires the installed build to be registered with ONYA.",
  },
] as const;

export default function PoliciesScreen() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.backAction}
          >
            <Ionicons color={palette.white} name="arrow-back-outline" size={22} />
            <Text style={styles.backText}>BACK</Text>
          </Pressable>
          <Text style={styles.brand}>ONYA</Text>
        </View>
        <View style={styles.hero}>
          <Text style={styles.kicker}>PILOT POLICIES</Text>
          <Text style={styles.title}>CLEAR RULES. SAFE HANDOFFS.</Text>
          <Text style={styles.subtitle}>
            Plain-language operating boundaries for this ONYA MVP.
          </Text>
        </View>
        {policies.map((policy, index) => (
          <View key={policy.title} style={styles.policy}>
            <Text style={styles.index}>{String(index + 1).padStart(2, "0")}</Text>
            <View style={styles.policyCopy}>
              <Text style={styles.policyTitle}>{policy.title}</Text>
              <Text style={styles.policyBody}>{policy.body}</Text>
            </View>
          </View>
        ))}
        <Text style={styles.legalNote}>
          PILOT SUMMARY · FINAL LEGAL DOCUMENTS REQUIRE AUSTRALIAN LEGAL REVIEW
          BEFORE PUBLIC RELEASE
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.black, flex: 1 },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 560,
    minHeight: "100%",
    width: "100%",
  },
  header: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 62,
    paddingHorizontal: 18,
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 44 },
  backText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1,
  },
  brand: {
    color: palette.white,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 25,
    letterSpacing: -1.5,
  },
  hero: { backgroundColor: palette.cobalt, padding: 20, paddingBottom: 30 },
  kicker: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  title: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 41,
    lineHeight: 45,
    marginTop: 10,
  },
  subtitle: {
    color: palette.white,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
  },
  policy: {
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    flexDirection: "row",
  },
  index: {
    backgroundColor: palette.coral,
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
    paddingHorizontal: 14,
    paddingTop: 18,
    width: 62,
  },
  policyCopy: { flex: 1, padding: 18 },
  policyTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
  },
  policyBody: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 20,
    marginTop: 6,
  },
  legalNote: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
    lineHeight: 16,
    padding: 20,
  },
});
