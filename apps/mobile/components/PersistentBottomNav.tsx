import { Ionicons } from "@expo/vector-icons";
import { Link, useGlobalSearchParams, usePathname } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { palette, radius, type, typeSize } from "../lib/theme";

export type AppMode = "carrier" | "customer";

type NavItem = {
  activeIcon: keyof typeof Ionicons.glyphMap;
  href: {
    pathname: "/" | "/activity" | "/business-runs";
    params?: Record<string, string>;
  };
  icon: keyof typeof Ionicons.glyphMap;
  key: string;
  label: string;
};

const carrierItems: NavItem[] = [
  {
    activeIcon: "home",
    href: { pathname: "/", params: { mode: "carrier", tab: "signals" } },
    icon: "home-outline",
    key: "home",
    label: "Home",
  },
  {
    activeIcon: "clipboard",
    href: { pathname: "/activity", params: { mode: "carrier" } },
    icon: "clipboard-outline",
    key: "activity",
    label: "Activity",
  },
  {
    activeIcon: "person",
    href: { pathname: "/", params: { mode: "carrier", tab: "me" } },
    icon: "person-outline",
    key: "account",
    label: "Account",
  },
];

const customerItems: NavItem[] = [
  {
    activeIcon: "paper-plane",
    href: { pathname: "/", params: { mode: "customer" } },
    icon: "paper-plane-outline",
    key: "requests",
    label: "Home",
  },
  {
    activeIcon: "clipboard",
    href: { pathname: "/activity", params: { mode: "customer" } },
    icon: "clipboard-outline",
    key: "activity",
    label: "Activity",
  },
  {
    activeIcon: "person", href: { pathname: "/", params: { mode: "customer", section: "account" } },
    icon: "person-outline", key: "account", label: "Account",
  },
];

export function PersistentBottomNav({ mode }: { mode: AppMode }) {
  const pathname = usePathname();
  const params = useGlobalSearchParams<{ section?: string; tab?: string; tripId?: string }>();
  const insets = useSafeAreaInsets();
  const items = mode === "carrier" ? carrierItems : customerItems;
  const active = activeTab(mode, pathname, params);
  const barHeight = 64 + Math.max(insets.bottom, 0);

  return (
    <View style={[styles.safeAreaSurface, { height: barHeight }]}>
      <View accessibilityRole="tablist" style={[styles.dock, { height: barHeight }]}>
        {items.map((item) => {
          const selected = item.key === active;
          const href = {
            ...item.href,
            params: {
              ...item.href.params,
              ...(typeof params.tripId === "string" ? { tripId: params.tripId } : {}),
            },
          };
          return (
            <Link asChild href={href} key={item.key}>
              <Pressable
                accessibilityLabel={item.label}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                style={StyleSheet.flatten([
                  styles.item,
                  selected ? styles.itemSelected : null,
                ])}
            >
              <Ionicons
                color={selected ? palette.brand : palette.muted}
                name={selected ? item.activeIcon : item.icon}
                size={23}
              />
              <Text
                numberOfLines={1}
                  style={[styles.label, selected ? styles.labelSelected : null]}
                >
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

function activeTab(
  mode: AppMode,
  pathname: string,
  params: { section?: string; tab?: string },
) {
  if (mode === "carrier") {
    if (pathname === "/activity" || pathname.startsWith("/deliveries/")) {
      return "activity";
    }
    if (pathname.startsWith("/marketplace/")) return "home";
    if (pathname === "/verification" || params.tab === "me") return "account";
    return "home";
  }

  if (pathname === "/activity") return "activity";
  if (pathname === "/business" || pathname === "/business-runs" || pathname === "/distribution") {
    return "account";
  }
  if (pathname === "/" && params.section === "account") return "account";
  return "requests";
}

const styles = StyleSheet.create({
  safeAreaSurface: {
    alignItems: "center",
    backgroundColor: palette.surface,
    bottom: 0,
    borderTopColor: palette.outline,
    borderTopWidth: StyleSheet.hairlineWidth,
    height: 64,
    left: 0,
    position: "absolute",
    right: 0,
    width: "100%",
    zIndex: 300,
  },
  dock: {
    alignItems: "center",
    backgroundColor: palette.surface,
    flexDirection: "row",
    gap: 4,
    maxWidth: 560,
    paddingHorizontal: 8,
    paddingBottom: 8,
    paddingTop: 6,
    width: "100%",
  },
  item: {
    alignItems: "center",
    borderRadius: radius.medium,
    flex: 1,
    gap: 2,
    minHeight: 56,
    justifyContent: "center",
    minWidth: 0,
    paddingBottom: 2,
  },
  itemSelected: { backgroundColor: palette.brandSoft },
  label: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.caption,
  },
  labelSelected: { color: palette.ink, fontFamily: type.label },
});
