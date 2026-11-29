import { Ionicons } from "@expo/vector-icons";
import { Link, type Href } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AccountJourney } from "./AccountJourney";
import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";
import { HomeModeSwitch } from "./HomeModeSwitch";
import { palette, type } from "../lib/theme";

const accountTools: { title: string; detail: string; icon: React.ComponentProps<typeof Ionicons>["name"]; href: Href; color: string }[] = [
  { title: "Carrier routes", detail: "Find someone going your way", icon: "navigate-outline", href: "/?mode=customer&section=carriers", color: "#E8EDFF" },
  { title: "Business runs", detail: "Your regular pickups", icon: "repeat-outline", href: "/business-runs", color: "#E5F2E8" },
  { title: "Letterbox drops", detail: "Manage your campaigns", icon: "mail-outline", href: "/distribution?mode=customer", color: "#FFF0D9" },
  { title: "Team & billing", detail: "Keep business moving", icon: "people-outline", href: "/business", color: "#F4E8F1" },
];

export function CustomerAccount({ name, canEarn, onSignOut }: { name: string; canEarn: boolean; onSignOut: () => void }) {
  const insets = useSafeAreaInsets();
  return <EdgeToEdgeSafeArea bottomColor={palette.surface} extendThroughBottom extendThroughTop topColor={palette.canvas}>
    <ScrollView style={styles.surface} contentContainerStyle={[styles.page, { paddingTop: insets.top + 20 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <View style={styles.headerCopy}><Text style={styles.eyebrow}>A LITTLE LOCAL LEGEND IN THE MAKING</Text><Text accessibilityRole="header" style={styles.title}>Your account</Text><Text style={styles.greeting}>{name === "there" ? "Make yourself at home." : `Hey ${name}, this is your corner.`}</Text></View>
        <View style={styles.avatar}><Text style={styles.initial}>{name === "there" ? "O" : name.charAt(0).toUpperCase()}</Text></View>
      </View>
      <HomeModeSwitch mode="customer" canEarn={canEarn} />
      <AccountJourney />
      <Text accessibilityRole="header" style={styles.sectionTitle}>Your everyday tools</Text>
      <View style={styles.tools}>{accountTools.map((tool) => <Link asChild key={tool.title} href={tool.href}>
        <Pressable accessibilityRole="link" style={styles.tool}>
          <View style={[styles.toolIcon, { backgroundColor: tool.color }]}><Ionicons name={tool.icon} size={24} color={palette.ink} /></View>
          <Text style={styles.toolTitle}>{tool.title}</Text><Text style={styles.toolDetail}>{tool.detail}</Text>
          <Ionicons name="arrow-forward" color={palette.brand} size={18} style={styles.arrow} />
        </Pressable>
      </Link>)}</View>
      <Link asChild href="/how-onya-works"><Pressable accessibilityRole="link" style={styles.help}><View style={styles.helpCopy}><Text style={styles.toolTitle}>A little help along the way?</Text><Text style={styles.toolDetail}>Explore how ONYA works</Text></View><Ionicons name="help-buoy-outline" size={28} color={palette.brand} /></Pressable></Link>
      <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.signOut}><Ionicons name="log-out-outline" size={20} color={palette.muted} /><Text style={styles.signOutText}>Sign out</Text></Pressable>
    </ScrollView>
  </EdgeToEdgeSafeArea>;
}

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: palette.canvas },
  page: { width: "100%", maxWidth: 560, alignSelf: "center", paddingHorizontal: 20, paddingBottom: 30, gap: 20 },
  header: { flexDirection: "row", justifyContent: "space-between", gap: 12, alignItems: "center" },
  headerCopy: { flex: 1, minWidth: 0 },
  eyebrow: { color: palette.brand, fontFamily: type.strong, fontSize: 8, letterSpacing: 0.6, marginBottom: 6 },
  title: { color: palette.ink, fontFamily: type.display, fontSize: 30, letterSpacing: -1 },
  greeting: { color: palette.muted, fontFamily: type.body, fontSize: 12, marginTop: 5 },
  avatar: { width: 48, height: 52, borderRadius: 18, backgroundColor: "#FFDC93", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  initial: { fontFamily: type.display, fontSize: 25, color: "#865414" },
  sectionTitle: { color: palette.ink, fontFamily: type.strong, fontSize: 20, letterSpacing: -0.5, marginTop: 6 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  tool: { backgroundColor: palette.white, flexBasis: "46%", flexGrow: 1, borderRadius: 20, padding: 16, gap: 8 },
  toolIcon: { width: 44, height: 44, borderRadius: 15, alignItems: "center", justifyContent: "center", marginBottom: 3 },
  toolTitle: { color: palette.ink, fontFamily: type.strong, fontSize: 14 },
  toolDetail: { color: palette.muted, fontFamily: type.body, fontSize: 12, lineHeight: 17 },
  arrow: { marginTop: 3 },
  help: { backgroundColor: palette.brandSoft, borderRadius: 20, padding: 18, flexDirection: "row", alignItems: "center", gap: 12 },
  helpCopy: { flex: 1, gap: 5 },
  signOut: { flexDirection: "row", minHeight: 48, alignItems: "center", justifyContent: "center", gap: 8 },
  signOutText: { color: palette.muted, fontFamily: type.label, fontSize: 13 },
  pressed: { opacity: 0.75 },
});
