import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { palette, radius, type, typeSize } from "../lib/theme";

export type CarrierNavTab = "home" | "signals" | "activity" | "account";
export const CARRIER_BOTTOM_NAV_HEIGHT = 72;

export function CarrierBottomNav({ active }: { active: CarrierNavTab }) {
  const insets = useSafeAreaInsets();
  const items: Array<{
    activeIcon: keyof typeof Ionicons.glyphMap;
    href: { pathname: "/" | "/activity"; params: Record<string, string> };
    icon: keyof typeof Ionicons.glyphMap;
    label: string;
    tab: CarrierNavTab;
  }> = [
    {
      activeIcon: "home",
      href: { pathname: "/", params: { mode: "carrier", tab: "run" } },
      icon: "home-outline",
      label: "Home",
      tab: "home",
    },
    {
      activeIcon: "search",
      href: { pathname: "/", params: { mode: "carrier", tab: "signals" } },
      icon: "search-outline",
      label: "Find jobs",
      tab: "signals",
    },
    {
      activeIcon: "clipboard",
      href: { pathname: "/activity", params: { mode: "carrier" } },
      icon: "clipboard-outline",
      label: "Activity",
      tab: "activity",
    },
    {
      activeIcon: "person",
      href: { pathname: "/", params: { mode: "carrier", tab: "me" } },
      icon: "person-outline",
      label: "Account",
      tab: "account",
    },
  ];

  return (
    <View
      style={[styles.dockLayer, { height: CARRIER_BOTTOM_NAV_HEIGHT + insets.bottom }]}
    >
      <View
        accessibilityRole="tablist"
        style={[styles.dock, { paddingBottom: insets.bottom }]}
      >
        {items.map((item) => {
          const selected = item.tab === active;
          return (
            <Link asChild href={item.href} key={item.tab}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={StyleSheet.flatten([
                  styles.item,
                  selected ? styles.itemSelected : null,
                ])}
              >
                <Ionicons
                  color={selected ? palette.ink : palette.muted}
                  name={selected ? item.activeIcon : item.icon}
                  size={25}
                />
                <Text style={[styles.label, selected && styles.labelSelected]}>
                  {item.label}
                </Text>
              </Pressable>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dockLayer: {
    alignItems: "center",
    bottom: 0,
    elevation: 8,
    left: 0,
    position: "absolute",
    right: 0,
    zIndex: 20,
  },
  dock: {
    backgroundColor: palette.surface,
    borderTopColor: palette.outline,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: 4,
    height: "100%",
    maxWidth: 560,
    paddingHorizontal: 8,
    paddingTop: 6,
    width: "100%",
  },
  item: {
    alignItems: "center",
    borderRadius: radius.medium,
    flex: 1,
    gap: 4,
    height: 58,
    justifyContent: "center",
  },
  itemSelected: { backgroundColor: palette.brandSoft },
  label: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.caption,
  },
  labelSelected: { color: palette.ink, fontFamily: type.label },
});
