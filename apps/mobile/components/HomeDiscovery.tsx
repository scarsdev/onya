import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";

import { palette, type } from "../lib/theme";

// Metro needs a static asset reference to bundle this image on web and native.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const communityPickupArt = require("../assets/illustrations/community-pickup.png");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const communityEarnArt = require("../assets/illustrations/community-earn.png");

export type PickupKind = "parcel" | "store" | "groceries" | "marketplace";

const pickupIdeas: { kind: PickupKind; label: string; background: string }[] = [
  { kind: "parcel", label: "Parcels", background: "#FFF0D9" },
  { kind: "store", label: "Store pickups", background: "#E8EDFF" },
  { kind: "groceries", label: "Groceries", background: "#E5F2E8" },
  { kind: "marketplace", label: "Marketplace", background: "#F4E8F1" },
];

/** Small, local vector assets stay crisp without four extra image downloads. */
export function PickupArtwork({ kind, size = 74 }: { kind: PickupKind; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" aria-hidden={true}>
      <Ellipse cx="51" cy="84" rx="33" ry="6" fill="#17233C" opacity={0.08} />
      {kind === "parcel" ? <>
        <Path d="M17 34 52 20 84 36 49 51Z" fill="#EBC183" />
        <Path d="M17 34 49 51 49 84 17 66Z" fill="#C78C45" />
        <Path d="M49 51 84 36 84 69 49 84Z" fill="#E0A454" />
        <Path d="M32 28 65 44 73 41 40 25Z" fill="#FFF0CE" />
        <Path d="M65 44 73 41 73 57 65 61Z" fill="#F8DBA2" />
        <Path d="M26 53 40 60 40 69 26 62Z" fill="#F7EDDB" />
      </> : kind === "store" ? <>
        <Rect x="24" y="39" width="55" height="42" rx="3" fill="#C2D0FA" />
        <Rect x="57" y="53" width="14" height="28" rx="2" fill="#5776BE" />
        <Rect x="31" y="53" width="18" height="17" rx="2" fill="#F5FAFF" />
        <Path d="M22 27H77L87 44H13Z" fill="#2455E6" />
        <Path d="M30 27H39L35 44H24Z M49 27H58L61 44H49Z M68 27H77L87 44H75Z" fill="#F1F4FF" />
        <Path d="M13 44H24V47Q18 55 13 47Z M35 44H49V47Q42 55 35 47Z M61 44H75V47Q68 55 61 47Z" fill="#1C43B9" />
        <Circle cx="67" cy="69" r="1.5" fill="#FFF" />
      </> : kind === "groceries" ? <>
        <Path d="M26 49Q9 19 26 20Q37 20 38 42Q35 14 47 17Q57 21 45 49Z" fill="#519B62" />
        <Path d="M50 46 64 15Q69 7 77 13Q83 17 78 28L68 52Z" fill="#E2AD68" />
        <Path d="M64 24 73 29 M60 33 69 38" stroke="#BE8548" strokeWidth="3" strokeLinecap="round" />
        <Circle cx="49" cy="44" r="12" fill="#D77B4D" />
        <Path d="M22 43H79L74 83H27Z" fill="#D3AC78" />
        <Path d="M22 43 31 48 35 83H27Z" fill="#BA905E" />
        <Path d="M39 47V39Q39 27 50 27Q61 27 61 39V47" fill="none" stroke="#F7E8CB" strokeWidth="5" strokeLinecap="round" />
        <Path d="M47 66Q50 53 59 58Q60 68 47 70Z" fill="#5D8D5C" />
      </> : <>
        <Path d="M24 31Q24 23 34 23H68Q78 23 78 34V59H24Z" fill="#859BE0" />
        <Path d="M33 33Q33 30 39 30H64Q70 30 70 37V59H33Z" fill="#A9BBF4" />
        <Rect x="24" y="57" width="56" height="21" rx="6" fill="#597ACD" />
        <Rect x="16" y="49" width="18" height="29" rx="7" fill="#6F8BD9" />
        <Rect x="70" y="49" width="18" height="29" rx="7" fill="#4569BE" />
        <Path d="M25 77V85 M78 77V85" stroke="#8E664B" strokeWidth="5" strokeLinecap="round" />
        <Path d="M35 58H69" stroke="#C4D1F8" strokeWidth="3" strokeLinecap="round" />
      </>}
    </Svg>
  );
}

export function HomeGreeting({ name }: { name: string }) {
  return <Text style={styles.greeting}>{name === "there" ? "Good to have you here." : `Hey ${name}, good to see you.`}</Text>;
}

export function HomeHero({ mode }: { mode: "customer" | "carrier" }) {
  const sending = mode === "customer";
  const { width } = useWindowDimensions();
  const compact = width < 360;
  return (
    <View style={[styles.hero, !sending && styles.earnHero]}>
      <View style={styles.heroMain}>
        <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
          <Text style={styles.eyebrow}>{sending ? "A LITTLE LOCAL HELP" : "EVERYONE IS A COURIER"}</Text>
          <Text accessibilityRole="header" style={[styles.heroTitle, compact && styles.heroTitleCompact]}>{sending ? "Life’s busy.\nSend it\nwith ONYA." : "Earn on\nyour way."}</Text>
          <Text style={styles.heroBody}>{sending ? "Everyday pickups,\npeople going your way." : "Pick up. Drop off.\nGood on ya."}</Text>
        </View>
        <Image
          accessible={false}
          resizeMode="contain"
          source={sending ? communityPickupArt : communityEarnArt}
          style={[styles.heroArt, compact && styles.heroArtCompact]}
        />
      </View>
      {sending ? <Link asChild href="/requests/new/route?flow=send">
        <Pressable accessibilityRole="link" accessibilityLabel="Where’s the pickup?" style={styles.pickupLink}>
          {({ pressed }) => <View style={[styles.pickupAction, pressed && styles.pressed]}>
            {!compact ? <View style={styles.pickupIcon}><Ionicons name="location" color={palette.brand} size={21} /></View> : null}
            <Text style={styles.pickupText}>Where’s the pickup?</Text>
            <View style={styles.arrow}><Ionicons name="arrow-forward" color={palette.white} size={22} /></View>
          </View>}
        </Pressable>
      </Link> : null}
    </View>
  );
}

export function PickupShortcuts() {
  return (
    <View style={styles.shortcuts}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>What needs a lift?</Text>
      <View style={styles.shortcutRow}>
        {pickupIdeas.map(idea => <Link asChild key={idea.kind} href="/requests/new/route?flow=send">
          <Pressable accessibilityRole="link" accessibilityLabel={`Send ${idea.label.toLowerCase()}`} style={styles.shortcutLink}>
            {({ pressed }) => <View style={[styles.shortcutContent, pressed && styles.pressed]}>
              <View style={[styles.artTile, { backgroundColor: idea.background }]}><PickupArtwork kind={idea.kind} /></View>
              <Text style={styles.shortcutLabel}>{idea.label}</Text>
            </View>}
          </Pressable>
        </Link>)}
      </View>
    </View>
  );
}

export function EarnInvitation({ canEarn }: { canEarn: boolean }) {
  return <Link asChild href={canEarn ? "/?mode=carrier&tab=signals" : "/earn"}>
    <Pressable accessibilityRole="link" style={styles.invitationLink}>
      {({ pressed }) => <View style={[styles.invitation, pressed && styles.pressed]}>
        <View style={styles.invitationIcon}><Ionicons name="car-sport" size={34} color={palette.brand} /></View>
        <View style={styles.invitationCopy}>
          <Text style={styles.invitationEyebrow}>GOING THAT WAY ANYWAY?</Text>
          <Text style={styles.invitationTitle}>Make your trip an earning trip.</Text>
          <Text style={styles.invitationBody}>A bit of boot space. A little extra income.</Text>
          <Text style={styles.invitationAction}>Explore earning <Ionicons name="arrow-forward" size={14} /></Text>
        </View>
      </View>}
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  greeting: { color: palette.muted, fontFamily: type.label, fontSize: 13, marginTop: 4 },
  hero: { backgroundColor: "#E3EAFF", borderRadius: 24, padding: 18, overflow: "hidden" },
  earnHero: { backgroundColor: "#FFF0D6" },
  heroMain: { minHeight: 184, justifyContent: "center" },
  heroCopy: { width: "54%", zIndex: 1, paddingBottom: 8 },
  heroCopyCompact: { width: "60%" },
  eyebrow: { color: "#365CA0", fontFamily: type.strong, fontSize: 9, letterSpacing: 0.9, marginBottom: 9 },
  heroTitle: { color: palette.ink, fontFamily: type.display, fontSize: 28, lineHeight: 30, letterSpacing: -1.1 },
  heroTitleCompact: { fontSize: 24, lineHeight: 27 },
  heroBody: { color: "#485777", fontFamily: type.body, fontSize: 12, lineHeight: 17, marginTop: 9 },
  heroArt: { width: "58%", height: 188, position: "absolute", right: -16, bottom: -3 },
  heroArtCompact: { width: "51%", height: 170 },
  pickupLink: { marginTop: 10 },
  pickupAction: { minHeight: 58, backgroundColor: palette.white, borderRadius: 17, flexDirection: "row", alignItems: "center", padding: 7, gap: 9 },
  pickupIcon: { width: 30, alignItems: "center" },
  pickupText: { fontFamily: type.strong, fontSize: 16, color: palette.ink, flex: 1 },
  arrow: { width: 42, height: 42, borderRadius: 13, backgroundColor: palette.brand, alignItems: "center", justifyContent: "center" },
  shortcuts: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 6, gap: 15 },
  sectionTitle: { fontFamily: type.strong, fontSize: 20, letterSpacing: -0.5, color: palette.ink },
  shortcutRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  shortcutLink: { flex: 1, minHeight: 108 },
  shortcutContent: { alignItems: "center", gap: 9 },
  artTile: { width: "100%", height: 78, borderRadius: 20, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  shortcutLabel: { fontFamily: type.label, fontSize: 12, lineHeight: 16, textAlign: "center", color: palette.ink },
  pressed: { opacity: 0.78, transform: [{ scale: 0.97 }] },
  invitationLink: { marginHorizontal: 20, marginTop: 24, marginBottom: 12 },
  invitation: { backgroundColor: "#EAF1EB", borderRadius: 22, flexDirection: "row", alignItems: "center", padding: 19, gap: 16 },
  invitationIcon: { height: 62, width: 62, borderRadius: 20, backgroundColor: "#FFFFFF99", justifyContent: "center", alignItems: "center", transform: [{ rotate: "-6deg" }] },
  invitationCopy: { flex: 1, gap: 6 },
  invitationEyebrow: { fontFamily: type.strong, fontSize: 9, letterSpacing: 0.8, color: "#4D6B56" },
  invitationTitle: { fontFamily: type.strong, fontSize: 19, lineHeight: 24, letterSpacing: -0.4, color: palette.ink },
  invitationBody: { fontFamily: type.body, fontSize: 12, lineHeight: 18, color: palette.muted },
  invitationAction: { fontFamily: type.strong, fontSize: 13, marginTop: 4, color: palette.brand },
});
