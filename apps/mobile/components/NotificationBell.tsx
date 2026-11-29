import { Ionicons } from "@expo/vector-icons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getUnreadNotificationCount } from "../lib/notifications";
import { palette } from "../lib/theme";

export function NotificationBell({ compact = false }: { compact?: boolean }) {
  const [unreadCount, setUnreadCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void getUnreadNotificationCount()
        .then((count) => {
          if (active) setUnreadCount(count);
        })
        .catch(() => {
          if (active) setUnreadCount(0);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  return (
    <Link asChild href="/notifications">
      <Pressable
        accessibilityLabel={`Open notifications${
          unreadCount > 0 ? `, ${unreadCount} unread` : ""
        }`}
        accessibilityRole="link"
        style={StyleSheet.flatten([
          styles.button,
          compact ? styles.buttonCompact : null,
        ])}
      >
        <Ionicons
          color={palette.ink}
          name={unreadCount > 0 ? "notifications" : "notifications-outline"}
          size={compact ? 19 : 22}
        />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {unreadCount > 9 ? "9+" : unreadCount}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    height: 38,
    justifyContent: "center",
    position: "relative",
    width: 38,
  },
  buttonCompact: {
    height: 32,
    width: 32,
  },
  badge: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderColor: palette.white,
    borderRadius: 9,
    borderWidth: 1,
    height: 18,
    justifyContent: "center",
    minWidth: 18,
    paddingHorizontal: 3,
    position: "absolute",
    right: -7,
    top: -7,
  },
  badgeText: {
    color: palette.white,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 12,
    lineHeight: 11,
  },
});
