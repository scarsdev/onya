import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { Platform } from "react-native";

import { requireSupabase } from "./supabase";

const LOCATION_TASK_NAME = "onya-active-delivery-location";
const ACTIVE_REQUEST_KEY = "onya.location.active-request.v1";
const LOCATION_QUEUE_KEY = "onya.location.pending-updates.v1";
const MAX_QUEUED_UPDATES = 120;
let queueTransaction: Promise<void> = Promise.resolve();

export interface DeliveryLocationUpdate {
  accuracyM: number | null;
  capturedAt: string;
  headingDegrees: number | null;
  latitude: number;
  longitude: number;
  requestId: string;
  speedMps: number | null;
}

function finiteOrNull(value: number | null) {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}

function fromLocationObject(
  requestId: string,
  location: Location.LocationObject,
): DeliveryLocationUpdate {
  return {
    accuracyM: finiteOrNull(location.coords.accuracy),
    capturedAt: new Date(location.timestamp).toISOString(),
    headingDegrees: finiteOrNull(location.coords.heading),
    latitude: location.coords.latitude,
    longitude: location.coords.longitude,
    requestId,
    speedMps: finiteOrNull(location.coords.speed),
  };
}

async function readQueue(): Promise<DeliveryLocationUpdate[]> {
  const stored = await AsyncStorage.getItem(LOCATION_QUEUE_KEY);
  if (!stored) return [];
  try {
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as DeliveryLocationUpdate[]) : [];
  } catch {
    await AsyncStorage.removeItem(LOCATION_QUEUE_KEY);
    return [];
  }
}

async function writeQueue(queue: DeliveryLocationUpdate[]) {
  if (queue.length === 0) {
    await AsyncStorage.removeItem(LOCATION_QUEUE_KEY);
    return;
  }
  await AsyncStorage.setItem(
    LOCATION_QUEUE_KEY,
    JSON.stringify(queue.slice(-MAX_QUEUED_UPDATES)),
  );
}

async function uploadLocation(update: DeliveryLocationUpdate) {
  const { error } = await requireSupabase().rpc("update_delivery_location", {
    p_accuracy_m: update.accuracyM,
    p_captured_at: update.capturedAt,
    p_heading_degrees: update.headingDegrees,
    p_latitude: update.latitude,
    p_longitude: update.longitude,
    p_request_id: update.requestId,
    p_speed_mps: update.speedMps,
  });
  if (error) throw error;
}

function isPermanentLocationError(error: unknown) {
  return (
    typeof error === "object" &&
    error != null &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message.includes(
      "Carrier location can only be shared during active transit",
    )
  );
}

function serialiseQueue<T>(operation: () => Promise<T>) {
  const result = queueTransaction.then(operation, operation);
  queueTransaction = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function flushLocationQueueUnlocked() {
  const queue = await readQueue();
  if (queue.length === 0) return 0;

  let sent = 0;
  for (const update of queue) {
    try {
      await uploadLocation(update);
      sent += 1;
    } catch (error) {
      if (isPermanentLocationError(error)) {
        sent = queue.length;
        const started =
          Platform.OS !== "web" &&
          (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME));
        if (started) {
          await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
        }
        await AsyncStorage.removeItem(ACTIVE_REQUEST_KEY);
        break;
      } else {
        break;
      }
    }
  }
  await writeQueue(queue.slice(sent));
  return sent;
}

export function flushLocationQueue() {
  return serialiseQueue(flushLocationQueueUnlocked);
}

async function queueLocationUpdates(
  requestId: string,
  locations: Location.LocationObject[],
) {
  return serialiseQueue(async () => {
    const queue = await readQueue();
    queue.push(
      ...locations.map((location) => fromLocationObject(requestId, location)),
    );
    await writeQueue(queue);
    return flushLocationQueueUnlocked();
  });
}

export function queueLocationUpdate(
  requestId: string,
  location: Location.LocationObject,
) {
  return queueLocationUpdates(requestId, [location]);
}

export async function getActiveTrackingRequestId() {
  return AsyncStorage.getItem(ACTIVE_REQUEST_KEY);
}

export async function isTrackingDelivery(requestId: string) {
  if (Platform.OS === "web") return false;
  const [activeRequestId, registered] = await Promise.all([
    getActiveTrackingRequestId(),
    Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME),
  ]);
  return activeRequestId === requestId && registered;
}

export async function startDeliveryTracking(requestId: string) {
  if (Platform.OS === "web") {
    throw new Error("Background delivery tracking requires the ONYA mobile app.");
  }

  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== Location.PermissionStatus.GRANTED) {
    throw new Error("Location access is required to share this delivery.");
  }

  const firstLocation = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });
  await queueLocationUpdate(requestId, firstLocation);

  const background = await Location.requestBackgroundPermissionsAsync();
  if (background.status !== Location.PermissionStatus.GRANTED) {
    throw new Error(
      "Choose Always Allow so ONYA can keep the customer updated while you drive.",
    );
  }

  const existingRequestId = await getActiveTrackingRequestId();
  const alreadyStarted =
    await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  if (alreadyStarted && existingRequestId !== requestId) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }

  await AsyncStorage.setItem(ACTIVE_REQUEST_KEY, requestId);
  if (!alreadyStarted || existingRequestId !== requestId) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, {
      accuracy: Location.Accuracy.Balanced,
      activityType: Location.ActivityType.AutomotiveNavigation,
      deferredUpdatesDistance: 100,
      deferredUpdatesInterval: 60_000,
      distanceInterval: 40,
      foregroundService: {
        notificationBody:
          "Your assigned customer can see this delivery's live position.",
        notificationColor: "#1738FF",
        notificationTitle: "ONYA delivery tracking is active",
      },
      pausesUpdatesAutomatically: true,
      showsBackgroundLocationIndicator: true,
      timeInterval: 45_000,
    });
  }

  return firstLocation;
}

export async function stopDeliveryTracking() {
  const started =
    Platform.OS !== "web" &&
    (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME));
  if (started) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
  }
  await AsyncStorage.removeItem(ACTIVE_REQUEST_KEY);
  await flushLocationQueue();
}

if (!TaskManager.isTaskDefined(LOCATION_TASK_NAME)) {
  TaskManager.defineTask(LOCATION_TASK_NAME, async ({ data, error }) => {
    if (error || !data) return;
    const requestId = await getActiveTrackingRequestId();
    if (!requestId) return;

    const locations = (
      data as { locations?: Location.LocationObject[] }
    ).locations;
    if (!locations?.length) return;

    await queueLocationUpdates(requestId, locations);
  });
}
