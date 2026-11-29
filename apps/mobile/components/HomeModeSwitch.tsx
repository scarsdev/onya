import { Ionicons } from "@expo/vector-icons";
import { Link, useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { palette, type } from "../lib/theme";

/** Keep the two jobs people come to ONYA for visible, in either workspace. */
export function HomeModeSwitch({ mode, canEarn = true }: {
  mode: "customer" | "carrier";
  canEarn?: boolean;
}) {
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  return (
    <View accessibilityRole="tablist" style={styles.switch}>
      {([
        { key: "customer", label: "Send", icon: "cube-outline" },
        { key: "carrier", label: "Earn", icon: "car-outline" },
      ] as const).map(item => (
        <Link asChild href={item.key === "carrier" && !canEarn ? "/earn" : {
          pathname: "/",
          params: {
            mode: item.key,
            ...(item.key === "carrier" ? { tab: "signals" } : {}),
            ...(typeof tripId === "string" ? { tripId } : {}),
          },
        }} key={item.key}>
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: mode === item.key }}
            style={StyleSheet.flatten([styles.option, mode === item.key && styles.selected])}>
            <Ionicons name={item.icon} size={20} color={mode === item.key ? palette.white : palette.ink} />
            <Text style={[styles.label, mode === item.key && styles.selectedLabel]}>{item.label}</Text>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: { flexDirection: "row", backgroundColor: palette.surfaceMuted, padding: 4, borderRadius: 18, gap: 4, marginVertical: 18 },
  option: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14 },
  selected: { backgroundColor: palette.brand },
  label: { color: palette.ink, fontFamily: type.strong, fontSize: 16 },
  selectedLabel: { color: palette.white },
});
