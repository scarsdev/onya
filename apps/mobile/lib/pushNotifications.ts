import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { requireSupabase } from "./supabase";

const PUSH_TOKEN_KEY = "onya.push.expo-token.v1";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function registerForPushNotifications() {
  if (
    Platform.OS === "web" ||
    process.env.EXPO_PUBLIC_PUSH_ADAPTER !== "expo"
  ) {
    return null;
  }
  if (!Device.isDevice) {
    throw new Error("Push notifications require a physical device.");
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("delivery-updates", {
      importance: Notifications.AndroidImportance.HIGH,
      name: "Delivery updates",
      sound: "default",
      vibrationPattern: [0, 250, 250, 250],
    });
  }

  const existingPermissions = await Notifications.getPermissionsAsync();
  const permissions = existingPermissions.granted
    ? existingPermissions
    : await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
  if (!permissions.granted) {
    throw new Error("Notification permission was not granted.");
  }

  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
    Constants.easConfig?.projectId ??
    (Constants.expoConfig?.extra?.eas as { projectId?: string } | undefined)
      ?.projectId;
  if (!projectId) {
    throw new Error("EXPO_PUBLIC_EAS_PROJECT_ID is not configured.");
  }

  const token = (
    await Notifications.getExpoPushTokenAsync({ projectId })
  ).data;
  const { error } = await requireSupabase().rpc("register_device_push_token", {
    p_app_version: Constants.expoConfig?.version ?? null,
    p_device_name: Device.deviceName ?? null,
    p_platform: Platform.OS,
    p_token: token,
  });
  if (error) throw error;
  await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
  return token;
}

export async function disableCurrentPushToken() {
  if (Platform.OS === "web") return false;
  const token = await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) return false;
  const { error } = await requireSupabase().rpc("disable_device_push_token", {
    p_token: token,
  });
  if (error) throw error;
  await AsyncStorage.removeItem(PUSH_TOKEN_KEY);
  return true;
}

export function notificationActionPath(
  response: Notifications.NotificationResponse | null,
) {
  const value = response?.notification.request.content.data?.actionPath;
  return typeof value === "string" && value.startsWith("/") ? value : null;
}

export function addPushResponseListener(
  listener: (actionPath: string) => void,
) {
  if (Platform.OS === "web") {
    return { remove() {} };
  }
  return Notifications.addNotificationResponseReceivedListener((response) => {
    const actionPath = notificationActionPath(response);
    if (actionPath) listener(actionPath);
  });
}

export async function getLastPushActionPath() {
  if (Platform.OS === "web") return null;
  return notificationActionPath(
    await Notifications.getLastNotificationResponseAsync(),
  );
}
