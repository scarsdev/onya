import { Ionicons } from "@expo/vector-icons";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { palette, type } from "../lib/theme";

/** Keeps optional workflows available without making every screen a long form. */
export function Disclosure({ title, summary, children, defaultOpen = false, expanded, onExpandedChange }: {
  title: string; summary?: string; children: ReactNode; defaultOpen?: boolean;
  expanded?: boolean; onExpandedChange?: (open: boolean) => void;
}) {
  const [internalOpen, setOpen] = useState(defaultOpen);
  const open = expanded ?? internalOpen;
  return <View style={{ gap: 12 }}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      onPress={() => { setOpen(!open); onExpandedChange?.(!open); }}
      style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, minHeight: 48, backgroundColor: palette.surface, borderRadius: 18 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ fontFamily: type.strong, color: palette.ink, fontSize: 16 }}>{title}</Text>
        {summary ? <Text style={{ color: palette.muted, fontSize: 14 }}>{summary}</Text> : null}
      </View>
      <Ionicons name={open ? "chevron-up" : "chevron-down"} size={20} color={palette.ink} />
    </Pressable>
    <View style={open ? undefined : { display: "none" }}>{children}</View>
  </View>;
}
