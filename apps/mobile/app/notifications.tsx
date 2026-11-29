import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { TransparentPage } from "../components/TransparentPage";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../lib/notifications";
import type {
  NotificationType,
  OnyaNotification,
} from "../lib/notifications";
import { palette, radius, shadow, space, type, typeSize } from "../lib/theme";

type InboxFilter = "all" | "unread";

const notificationIcons: Record<
  NotificationType,
  keyof typeof Ionicons.glyphMap
> = {
  matching_trip: "git-compare-outline",
  new_offer: "pricetag-outline",
  offer_accepted: "checkmark-circle-outline",
  payment_required: "card-outline",
  collection_reminder: "cube-outline",
  item_collected: "car-outline",
  carrier_approaching: "navigate-outline",
  delivery_completed: "flag-outline",
  review_available: "star-outline",
  dispute_update: "warning-outline",
  verification_update: "shield-checkmark-outline",
  payment_update: "wallet-outline",
  business_run_ready: "calendar-outline",
  delivery_message: "chatbubble-ellipses-outline",
  stop_nearby: "navigate-circle-outline",
  stop_late: "time-outline",
  delivery_reassigned: "swap-horizontal-outline",
  system: "radio-outline",
};

export default function NotificationsScreen() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<OnyaNotification[]>([]);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState("");

  const loadInbox = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      setNotifications(await listNotifications());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadInbox();
    }, [loadInbox]),
  );

  const unreadCount = notifications.reduce(
    (count, notification) => count + (notification.read_at ? 0 : 1),
    0,
  );
  const visibleNotifications = useMemo(
    () =>
      filter === "unread"
        ? notifications.filter((notification) => !notification.read_at)
        : notifications,
    [filter, notifications],
  );

  async function openNotification(notification: OnyaNotification) {
    setWorking(notification.id);
    setError("");
    try {
      if (!notification.read_at) {
        await markNotificationRead(notification.id);
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id
              ? { ...item, read_at: new Date().toISOString() }
              : item,
          ),
        );
      }
      if (notification.action_path) {
        router.push(notification.action_path as never);
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(null);
    }
  }

  async function markEverythingRead() {
    setWorking("all");
    setError("");
    try {
      await markAllNotificationsRead();
      const readAt = new Date().toISOString();
      setNotifications((current) =>
        current.map((notification) => ({ ...notification, read_at: readAt })),
      );
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking(null);
    }
  }

  return (
    <TransparentPage style={styles.safeArea}>
      <View style={styles.shell}>
        <View style={styles.header}>
          <View style={styles.headerBar}>
            <Pressable
              accessibilityLabel="Go back"
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Ionicons color={palette.ink} name="arrow-back-outline" size={23} />
            </Pressable>
            <Text style={styles.brand}>ONYA</Text>
            <View style={styles.signalMark}>
              <Ionicons color={palette.brand} name="notifications-outline" size={21} />
            </View>
          </View>
          <Text style={styles.eyebrow}>Notifications</Text>
          <Text style={styles.title}>Stay ahead of your run.</Text>
          <View style={styles.headerStats}>
            <View>
              <Text style={styles.statValue}>{unreadCount}</Text>
              <Text style={styles.statLabel}>Unread</Text>
            </View>
            <View style={styles.statRule} />
            <View>
              <Text style={styles.statValue}>{notifications.length}</Text>
              <Text style={styles.statLabel}>Latest updates</Text>
            </View>
          </View>
        </View>

        <View style={styles.filterBar}>
          <View style={styles.filters} accessibilityRole="tablist">
            {(["all", "unread"] as InboxFilter[]).map((value) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: filter === value }}
                key={value}
                onPress={() => setFilter(value)}
                style={[
                  styles.filterButton,
                  filter === value ? styles.filterButtonActive : null,
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    filter === value ? styles.filterTextActive : null,
                  ]}
                >
                  {value === "all" ? "All" : `Unread ${unreadCount}`}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            disabled={unreadCount === 0 || working === "all"}
            onPress={() => void markEverythingRead()}
          >
            <Text
              style={[
                styles.markAll,
                unreadCount === 0 ? styles.markAllDisabled : null,
              ]}
            >
              Mark all read
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              onRefresh={() => void loadInbox(true)}
              refreshing={refreshing}
              tintColor={palette.cobalt}
            />
          }
          showsVerticalScrollIndicator={false}
        >
          {loading ? (
            <View style={styles.statePanel}>
              <ActivityIndicator color={palette.cobalt} />
              <Text style={styles.stateText}>Loading updates…</Text>
            </View>
          ) : null}
          {!loading && error ? (
            <View style={styles.errorPanel}>
              <Text style={styles.errorTitle}>Could not load updates</Text>
              <Text style={styles.errorBody}>{error}</Text>
              <Pressable onPress={() => void loadInbox()} style={styles.retryButton}>
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </View>
          ) : null}
          {!loading && !error && visibleNotifications.length === 0 ? (
            <View style={styles.emptyPanel}>
              <Ionicons color={palette.cobalt} name="radio-outline" size={34} />
              <Text style={styles.emptyTitle}>
                {filter === "unread" ? "You’re all caught up" : "No updates yet"}
              </Text>
              <Text style={styles.emptyBody}>
                Offers, collection reminders and delivery updates will land here.
              </Text>
            </View>
          ) : null}
          {!loading && !error
            ? visibleNotifications.map((notification) => (
                <Pressable
                  accessibilityLabel={`${notification.title}. ${notification.body}`}
                  accessibilityRole="button"
                  disabled={working === notification.id}
                  key={notification.id}
                  onPress={() => void openNotification(notification)}
                  style={[
                    styles.notification,
                    notification.read_at ? styles.notificationRead : null,
                  ]}
                >
                  <View
                    style={[
                      styles.iconPanel,
                      notification.read_at ? styles.iconPanelRead : null,
                    ]}
                  >
                    <Ionicons
                      color={notification.read_at ? palette.subtle : palette.brand}
                      name={notificationIcons[notification.notification_type]}
                      size={23}
                    />
                  </View>
                  <View style={styles.notificationCopy}>
                    <View style={styles.notificationTop}>
                      <Text style={styles.notificationType}>
                        {notification.notification_type
                          .replaceAll("_", " ")}
                      </Text>
                      <Text style={styles.notificationTime}>
                        {relativeTime(notification.created_at)}
                      </Text>
                    </View>
                    <Text style={styles.notificationTitle}>
                      {notification.title}
                    </Text>
                    <Text style={styles.notificationBody}>{notification.body}</Text>
                  </View>
                  <View style={styles.notificationEnd}>
                    {!notification.read_at ? <View style={styles.unreadDot} /> : null}
                    {notification.action_path ? (
                      <Ionicons
                        color={palette.black}
                        name="arrow-forward-outline"
                        size={21}
                      />
                    ) : null}
                  </View>
                </Pressable>
              ))
            : null}
        </ScrollView>
      </View>
    </TransparentPage>
  );
}

function relativeTime(value: string) {
  const elapsedMinutes = Math.max(
    0,
    Math.floor((Date.now() - new Date(value).getTime()) / 60000),
  );
  if (elapsedMinutes < 1) return "NOW";
  if (elapsedMinutes < 60) return `${elapsedMinutes}M`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return `${hours}H`;
  return `${Math.floor(hours / 24)}D`;
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : "Unable to load notifications.";
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  shell: { backgroundColor: palette.canvas, flex: 1 },
  header: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.xl,
    ...shadow.card,
  },
  headerBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  backButton: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 30,
    letterSpacing: -1.5,
  },
  signalMark: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    height: 38,
    justifyContent: "center",
    width: 38,
  },
  eyebrow: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: typeSize.meta,
    marginTop: space.xxl,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    letterSpacing: -1.2,
    lineHeight: 36,
    marginTop: space.sm,
  },
  headerStats: {
    alignItems: "center",
    flexDirection: "row",
    gap: 18,
    marginTop: 18,
  },
  statValue: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 23,
    lineHeight: 25,
  },
  statLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  statRule: { backgroundColor: palette.outline, height: 31, width: 1 },
  filterBar: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    justifyContent: "space-between",
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: 6,
  },
  filters: { flexDirection: "row" },
  filterButton: {
    borderRadius: radius.pill,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  filterButtonActive: { backgroundColor: palette.ink },
  filterText: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 12,
  },
  filterTextActive: { color: palette.white },
  markAll: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
  },
  markAllDisabled: { color: palette.subtle },
  list: { paddingBottom: 36, paddingTop: space.md },
  statePanel: { alignItems: "center", gap: 12, padding: 54 },
  stateText: {
    color: palette.subtle,
    fontFamily: type.label,
    fontSize: 12,
  },
  notification: {
    alignItems: "stretch",
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    flexDirection: "row",
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    minHeight: 116,
    overflow: "hidden",
    ...shadow.card,
  },
  notificationRead: { backgroundColor: palette.surface },
  iconPanel: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    justifyContent: "center",
    width: 58,
  },
  iconPanelRead: { backgroundColor: palette.surfaceMuted },
  notificationCopy: {
    flex: 1,
    paddingHorizontal: 13,
    paddingVertical: 13,
  },
  notificationTop: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  notificationType: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
    textTransform: "capitalize",
  },
  notificationTime: {
    color: palette.subtle,
    fontFamily: type.label,
    fontSize: 12,
  },
  notificationTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 18,
    lineHeight: 20,
    marginTop: 7,
  },
  notificationBody: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  notificationEnd: {
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 13,
  },
  unreadDot: {
    backgroundColor: palette.brand,
    borderRadius: 20,
    height: 9,
    width: 9,
  },
  errorPanel: {
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    padding: 24,
  },
  errorTitle: {
    color: palette.danger,
    fontFamily: type.strong,
    fontSize: 20,
  },
  errorBody: {
    color: palette.ink,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 6,
  },
  retryButton: {
    alignSelf: "flex-start",
    backgroundColor: palette.ink,
    borderRadius: radius.pill,
    marginTop: 15,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  retryText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 12,
  },
  emptyPanel: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    gap: 8,
    marginHorizontal: space.lg,
    padding: 54,
    ...shadow.card,
  },
  emptyTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 23,
    marginTop: 8,
  },
  emptyBody: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 18,
    maxWidth: 260,
    textAlign: "center",
  },
});
