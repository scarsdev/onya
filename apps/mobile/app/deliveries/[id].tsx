import { Disclosure } from "../../components/Disclosure";
import { isFreshLocation, locationAge } from "../../lib/deliveryPresentation";
import { Ionicons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import type { BarcodeScanningResult } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";
import { Link, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SignatureCanvas from "react-native-signature-canvas";
import type { SignatureViewRef } from "react-native-signature-canvas";
import QRCode from "react-native-qrcode-svg";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking as NativeLinking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  listDeliveryEvidence,
  recordDeliveryTemperature,
  removeDeliveryEvidence,
  updateDeliveryEvidence,
  uploadDeliveryPhoto,
  uploadDeliveryWaypointPhoto,
  uploadDeliverySignature,
} from "../../lib/deliveryEvidence";
import type {
  DeliveryEvidence,
  DeliveryEvidenceStage,
} from "../../lib/deliveryEvidence";
import { shareDeliveryReceipt } from "../../lib/deliveryReceipt";
import {
  advanceDelivery,
  advanceDeliveryWaypoint,
  getCurrentDeliveryLocation,
  getDeliveryPreferences,
  getDeliveryHandoffCode,
  getDeliveryRouteGeometry,
  getDeliveryWorkspace,
  listDeliveryExceptions,
  listDeliveryRouteWaypoints,
  listDeliveryWaypointProgress,
  listDeliveryMessages,
  markDeliveryConversationRead,
  sendDeliveryMessage,
  subscribeToDeliveryLocation,
  subscribeToDeliveryExceptions,
  subscribeToDeliveryMessages,
  subscribeToDeliveryWaypointProgress,
} from "../../lib/deliveries";
import type {
  DeliveryAction,
  DeliveryException,
  DeliveryLocation,
  DeliveryPreferences,
  DeliveryMessage,
  DeliveryState,
  DeliveryWorkspace,
  DeliveryWaypointProgress,
} from "../../lib/deliveries";
import type {
  DeliveryRouteGeometry,
  DeliveryRouteWaypoint,
} from "../../lib/requests";
import { RouteMap } from "../../components/RouteMap";
import { EdgeToEdgeSafeArea } from "../../components/EdgeToEdgeSafeArea";
import {
  isTrackingDelivery,
  startDeliveryTracking,
  stopDeliveryTracking,
} from "../../lib/locationTracking";
import { palette, radius, shadow, type, typeSize } from "../../lib/theme";
import { useAuth } from "../../providers/AuthProvider";

const stateLabels: Record<DeliveryState, string> = {
  draft: "Draft",
  open: "Open for offers",
  offer_selected: "Carrier selected",
  payment_required: "Payment required",
  accepted: "Payment protected",
  ready_for_pickup: "Ready for pickup",
  collected: "Collected",
  in_transit: "In transit",
  arriving: "Arriving",
  delivered_pending_confirmation: "Awaiting confirmation",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

const activeSteps: DeliveryState[] = [
  "accepted",
  "ready_for_pickup",
  "collected",
  "in_transit",
  "arriving",
  "delivered_pending_confirmation",
  "completed",
];

export default function DeliveryWorkspaceScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const { id, mode } = useLocalSearchParams<{
    id: string;
    mode?: "carrier" | "customer";
  }>();
  const [workspace, setWorkspace] = useState<DeliveryWorkspace | null>(null);
  const [preferences, setPreferences] =
    useState<DeliveryPreferences | null>(null);
  const [evidence, setEvidence] = useState<DeliveryEvidence[]>([]);
  const [messages, setMessages] = useState<DeliveryMessage[]>([]);
  const [evidenceNote, setEvidenceNote] = useState("");
  const [editingEvidenceId, setEditingEvidenceId] = useState<string | null>(null);
  const [editingEvidenceNote, setEditingEvidenceNote] = useState("");
  const [editingEvidenceTemperature, setEditingEvidenceTemperature] = useState("");
  const [evidenceSuccess, setEvidenceSuccess] = useState<string | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [recipientName, setRecipientName] = useState("");
  const [signatureOpen, setSignatureOpen] = useState(false);
  const signatureRef = useRef<SignatureViewRef>(null);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const messagesYRef = useRef(0);
  const messageInputRef = useRef<TextInput>(null);
  const workspaceScrollRef = useRef<ScrollView>(null);
  const actionPanelYRef = useRef(0);
  const [temperature, setTemperature] = useState("3.5");
  const [message, setMessage] = useState("");
  const [pin, setPin] = useState("");
  const [handoffCode, setHandoffCode] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [trackingActive, setTrackingActive] = useState(false);
  const [liveLocation, setLiveLocation] = useState<DeliveryLocation | null>(null);
  const [routeGeometry, setRouteGeometry] =
    useState<DeliveryRouteGeometry | null>(null);
  const [routeWaypoints, setRouteWaypoints] = useState<
    DeliveryRouteWaypoint[]
  >([]);
  const [waypointProgress, setWaypointProgress] = useState<
    DeliveryWaypointProgress[]
  >([]);
  const [deliveryExceptions, setDeliveryExceptions] = useState<
    DeliveryException[]
  >([]);
  const [waypointSuccess, setWaypointSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handoffError, setHandoffError] = useState<string | null>(null);
  const [handoffSuccess, setHandoffSuccess] = useState<
    "pickup" | "delivery" | null
  >(null);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const [
        nextWorkspace,
        nextPreferences,
        nextMessages,
        nextEvidence,
        nextTrackingActive,
        nextLocation,
        nextRouteGeometry,
        nextRouteWaypoints,
        nextWaypointProgress,
        nextDeliveryExceptions,
      ] =
        await Promise.all([
          getDeliveryWorkspace(id),
          getDeliveryPreferences(id),
          listDeliveryMessages(id),
          listDeliveryEvidence(id),
          isTrackingDelivery(id),
          getCurrentDeliveryLocation(id),
          getDeliveryRouteGeometry(id),
          listDeliveryRouteWaypoints(id),
          listDeliveryWaypointProgress(id),
          listDeliveryExceptions(id),
        ]);
      setWorkspace(nextWorkspace);
      setPreferences(nextPreferences);
      setMessages(nextMessages);
      void markDeliveryConversationRead(id);
      setEvidence(nextEvidence);
      setTrackingActive(nextTrackingActive);
      setLiveLocation(nextLocation);
      setRouteGeometry(nextRouteGeometry);
      setRouteWaypoints(nextRouteWaypoints);
      setWaypointProgress(nextWaypointProgress);
      setDeliveryExceptions(nextDeliveryExceptions);
      if (
        nextWorkspace.my_role === "customer" &&
        nextWorkspace.delivery_state === "ready_for_pickup"
      ) {
        setHandoffCode(await getDeliveryHandoffCode(id, "pickup"));
      } else if (
        nextWorkspace.my_role === "customer" &&
        ["in_transit", "arriving"].includes(nextWorkspace.delivery_state)
      ) {
        setHandoffCode(await getDeliveryHandoffCode(id, "delivery"));
      } else {
        setHandoffCode(null);
      }
      if (
        nextTrackingActive &&
        !["in_transit", "arriving"].includes(nextWorkspace.delivery_state)
      ) {
        await stopDeliveryTracking();
        setTrackingActive(false);
      }
    } catch (caught) {
      setError(errorMessage(caught, "Could not load delivery"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const refreshWorkspaceState = useCallback(async () => {
    if (!id) return null;
    const nextWorkspace = await getDeliveryWorkspace(id);
    setWorkspace(nextWorkspace);
    if (
      nextWorkspace.my_role === "customer" &&
      nextWorkspace.delivery_state === "ready_for_pickup"
    ) {
      setHandoffCode(await getDeliveryHandoffCode(id, "pickup"));
    } else if (
      nextWorkspace.my_role === "customer" &&
      ["in_transit", "arriving"].includes(nextWorkspace.delivery_state)
    ) {
      setHandoffCode(await getDeliveryHandoffCode(id, "delivery"));
    } else {
      setHandoffCode(null);
    }
    return nextWorkspace;
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  useEffect(() => {
    if (!id) return;
    return subscribeToDeliveryMessages(id, (incomingMessage) => {
      setMessages((current) =>
        current.some((item) => item.id === incomingMessage.id)
          ? current
          : [...current, incomingMessage],
      );
      if (incomingMessage.sender_id !== session?.user.id) {
        void markDeliveryConversationRead(id);
      }
    });
  }, [id, session?.user.id]);

  useEffect(() => {
    if (!workspace || mode === workspace.my_role) return;
    router.setParams({ mode: workspace.my_role });
  }, [mode, router, workspace]);

  useEffect(() => {
    if (!id) return;
    return subscribeToDeliveryLocation(id, (location) => {
      setLiveLocation(location);
      setWorkspace((current) =>
        current
          ? {
              ...current,
              eta_minutes: location?.eta_minutes ?? null,
              latitude: location?.latitude ?? null,
              location_updated_at: location?.updated_at ?? null,
              longitude: location?.longitude ?? null,
            }
          : current,
      );
    });
  }, [id]);

  useEffect(() => {
    if (!id) return;
    return subscribeToDeliveryWaypointProgress(id, (incomingProgress) => {
      setWaypointProgress((current) => {
        const existingIndex = current.findIndex(
          (item) => item.waypoint_id === incomingProgress.waypoint_id,
        );
        if (existingIndex < 0) return [...current, incomingProgress];
        return current.map((item, index) =>
          index === existingIndex ? incomingProgress : item,
        );
      });
    });
  }, [id]);

  useEffect(() => {
    if (!id) return;
    return subscribeToDeliveryExceptions(id, (incomingException) => {
      setDeliveryExceptions((current) => {
        const existingIndex = current.findIndex(
          (item) => item.id === incomingException.id,
        );
        if (existingIndex < 0) return [incomingException, ...current];
        return current.map((item, index) =>
          index === existingIndex ? incomingException : item,
        );
      });
    });
  }, [id]);

  const waypointProgressById = useMemo(
    () => new Map(waypointProgress.map((item) => [item.waypoint_id, item])),
    [waypointProgress],
  );
  const nextWaypoint = useMemo(
    () => routeWaypoints.find(
      (waypoint) =>
        waypointProgressById.get(waypoint.id)?.status !== "completed",
    ) ?? null,
    [routeWaypoints, waypointProgressById],
  );
  const allWaypointsCompleted =
    routeWaypoints.length === 0 || nextWaypoint == null;
  const activeException = deliveryExceptions.find(
    (item) => item.status !== "resolved",
  ) ?? null;
  const action = useMemo(() => {
    const next = workspace ? nextAction(workspace) : null;
    return next?.action === "mark_arriving" && !allWaypointsCompleted
      ? null
      : next;
  }, [allWaypointsCompleted, workspace]);
  const waitingStep = useMemo(
    () => (workspace && !action ? waitingStepFor(workspace) : null),
    [action, workspace],
  );
  const requiredPhotoStage: DeliveryEvidenceStage | null =
    action?.action === "verify_pickup"
      ? "pickup"
      : action?.action === "verify_delivery"
        ? "delivery"
        : null;
  const hasRequiredHandoffPhoto = requiredPhotoStage == null || evidence.some(
    (item) =>
      item.stage === requiredPhotoStage && item.evidence_type === "photo",
  );
  const mapUrl = useMemo(() => {
    if (!workspace) return "";
    const pickup =
      routeGeometry?.resolution_status === "ready" &&
      routeGeometry.pickup_latitude != null &&
      routeGeometry.pickup_longitude != null
        ? `${routeGeometry.pickup_latitude},${routeGeometry.pickup_longitude}`
        : `${workspace.pickup_address_line}, ${workspace.pickup_town}, Australia`;
    const dropoff =
      routeGeometry?.resolution_status === "ready" &&
      routeGeometry.destination_latitude != null &&
      routeGeometry.destination_longitude != null
        ? `${routeGeometry.destination_latitude},${routeGeometry.destination_longitude}`
        : `${workspace.destination_address_line}, ${workspace.destination_town}, Australia`;
    const activeWaypoint = workspace.delivery_state === "in_transit"
      ? nextWaypoint
      : null;
    const destination = activeWaypoint
        ? activeWaypoint.latitude != null && activeWaypoint.longitude != null
          ? `${activeWaypoint.latitude},${activeWaypoint.longitude}`
          : `${activeWaypoint.address_line}, ${activeWaypoint.town} ${activeWaypoint.postcode}, Australia`
        : dropoff;
    return (
      `https://maps.google.com/maps?saddr=${encodeURIComponent(pickup)}` +
      `&daddr=${encodeURIComponent(destination)}&dirflg=d&output=embed`
    );
  }, [nextWaypoint, routeGeometry, workspace]);

  const routeDistance = routeGeometry?.distance_meters != null
    ? `${Math.round(routeGeometry.distance_meters / 1000)} KM`
    : null;
  const routeDuration = routeGeometry?.duration_seconds != null
    ? formatDuration(routeGeometry.duration_seconds)
    : null;

  async function shareDelivery() {
    if (!workspace) return;
    await Share.share({
      message:
        `${workspace.item_name ?? "ONYA delivery"} · ` +
        `${workspace.pickup_town} to ${workspace.destination_town} · ` +
        `${stateLabels[workspace.delivery_state]}.`,
      title: "ONYA delivery status",
    });
  }

  function openNavigation() {
    if (!workspace || !id) return;
    const headingToPickup =
      workspace.delivery_state === "accepted" ||
      workspace.delivery_state === "ready_for_pickup";
    const activeWaypoint = workspace.delivery_state === "in_transit"
      ? nextWaypoint
      : null;
    router.push({
      pathname: "/navigation",
      params: {
        destination: headingToPickup
          ? `${workspace.pickup_address_line}, ${workspace.pickup_town}, Australia`
          : activeWaypoint
            ? `${activeWaypoint.address_line}, ${activeWaypoint.town}, Australia`
          : `${workspace.destination_address_line}, ${workspace.destination_town}, Australia`,
        etaMinutes: String(workspace.eta_minutes ?? ""),
        origin:
          workspace.latitude != null && workspace.longitude != null
            ? `${workspace.latitude},${workspace.longitude}`
            : `${workspace.pickup_town}, Australia`,
        pickupName: headingToPickup
          ? workspace.pickup_contact_name
          : activeWaypoint
            ? activeWaypoint.contact_name
          : workspace.destination_contact_name,
        requestId: id,
      },
    });
  }

  async function markWaypointArrived(waypoint: DeliveryRouteWaypoint) {
    if (!id) return;
    setWorking(`waypoint-arrive-${waypoint.id}`);
    setError(null);
    setWaypointSuccess(null);
    try {
      let latitude: number | null = null;
      let longitude: number | null = null;
      let accuracyM: number | null = null;
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) {
        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
        accuracyM = position.coords.accuracy;
      }
      const progress = await advanceDeliveryWaypoint({
        accuracyM,
        action: "mark_arrived",
        latitude,
        longitude,
        requestId: id,
        waypointId: waypoint.id,
      });
      setWaypointProgress((current) =>
        current.some((item) => item.waypoint_id === progress.waypoint_id)
          ? current.map((item) =>
              item.waypoint_id === progress.waypoint_id ? progress : item,
            )
          : [...current, progress],
      );
      setWaypointSuccess(`ARRIVAL RECORDED · STOP ${waypoint.stop_order}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Arrival could not be recorded");
    } finally {
      setWorking(null);
    }
  }

  async function completeWaypoint(
    waypoint: DeliveryRouteWaypoint,
    source: "camera" | "library" = Platform.OS === "web" ? "library" : "camera",
  ) {
    if (!id) return;
    setError(null);
    setWaypointSuccess(null);
    const usesLibrary = Platform.OS === "web" || source === "library";
    const permission = usesLibrary
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      const message = usesLibrary
        ? "Photo library access is required to add stop proof."
        : "Camera access is required to add stop proof.";
      setError(message);
      if (Platform.OS !== "web") {
        Alert.alert("STOP PROOF NEEDED", message, [
          { text: "CANCEL", style: "cancel" },
          { text: "OPEN SETTINGS", onPress: () => void NativeLinking.openSettings() },
        ]);
      }
      return;
    }

    const result = usesLibrary
      ? await ImagePicker.launchImageLibraryAsync({
        allowsMultipleSelection: false,
        base64: Platform.OS !== "web",
        mediaTypes: ["images"],
        quality: 0.72,
        selectionLimit: 1,
      })
      : await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        base64: true,
        cameraType: ImagePicker.CameraType.back,
        mediaTypes: ["images"],
        quality: 0.72,
      });
    if (result.canceled || !result.assets[0]) return;

    setWorking(`waypoint-complete-${waypoint.id}`);
    try {
      const proof = await uploadDeliveryWaypointPhoto({
        asset: result.assets[0],
        note: `Stop ${waypoint.stop_order} completed for ${waypoint.contact_name}`,
        requestId: id,
        waypointId: waypoint.id,
      });
      const progress = await advanceDeliveryWaypoint({
        action: "complete",
        evidenceId: proof.id,
        note: waypoint.instructions,
        requestId: id,
        waypointId: waypoint.id,
      });
      setWaypointProgress((current) =>
        current.some((item) => item.waypoint_id === progress.waypoint_id)
          ? current.map((item) =>
              item.waypoint_id === progress.waypoint_id ? progress : item,
            )
          : [...current, progress],
      );
      setEvidence(await listDeliveryEvidence(id));
      setWaypointSuccess(`STOP ${waypoint.stop_order} COMPLETE · PHOTO SAVED`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Stop could not be completed");
    } finally {
      setWorking(null);
    }
  }

  function openHelp() {
    Alert.alert(
      "Delivery help",
      "Message the other participant first. If the delivery is unsafe, delayed or incorrect, report a delivery problem so ONYA can protect the record.",
      [
        { text: "Close", style: "cancel" },
        {
          text: "Message",
          onPress: () => { setMessagesOpen(true); requestAnimationFrame(() => { workspaceScrollRef.current?.scrollTo({ y: messagesYRef.current, animated: true }); messageInputRef.current?.focus(); }); },
        },
      ],
    );
  }

  async function runAction(nextActionValue: DeliveryAction) {
    if (!id) return;
    setWorking(nextActionValue);
    setError(null);
    if (["verify_pickup", "verify_delivery"].includes(nextActionValue)) {
      setHandoffError(null);
      setHandoffSuccess(null);
    }
    try {
      await advanceDelivery(id, nextActionValue, pin);
      if (nextActionValue === "verify_pickup") {
        setHandoffSuccess("pickup");
      } else if (nextActionValue === "verify_delivery") {
        setHandoffSuccess("delivery");
      }
      if (
        trackingActive &&
        ["verify_delivery", "raise_dispute"].includes(nextActionValue)
      ) {
        await stopDeliveryTracking();
        setTrackingActive(false);
      }
      setPin("");
      await refreshWorkspaceState();
    } catch (caught) {
      const actionError =
        caught instanceof Error ? caught.message : "Action failed";
      setError(actionError);
      if (["verify_pickup", "verify_delivery"].includes(nextActionValue)) {
        setHandoffError(actionError);
      }
    } finally {
      setWorking(null);
    }
  }

  async function sendMessage() {
    if (!id || !message.trim()) return;
    setWorking("message");
    setError(null);
    try {
      const body = message.trim();
      const messageId = await sendDeliveryMessage(id, body);
      setMessages((current) =>
        current.some((item) => item.id === messageId)
          ? current
          : [
              ...current,
              {
                body,
                created_at: new Date().toISOString(),
                id: messageId,
                message_type: "user",
                request_id: id,
                sender_id: session?.user.id ?? null,
              },
            ],
      );
      setMessage("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Message failed");
    } finally {
      setWorking(null);
    }
  }

  async function toggleLocationTracking() {
    if (!id) return;
    setWorking("location");
    setError(null);
    try {
      if (trackingActive) {
        await stopDeliveryTracking();
        setTrackingActive(false);
      } else {
        await startDeliveryTracking(id);
        setTrackingActive(true);
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Location update failed",
      );
    } finally {
      setWorking(null);
    }
  }

  async function openHandoffScanner() {
    setError(null);
    const permission = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();
    if (!permission.granted) {
      setError("Camera access is required to scan the handoff QR.");
      return;
    }
    setScannerOpen(true);
  }

  function scanHandoffCode(result: BarcodeScanningResult) {
    if (!id || !action?.requiresPin) return;
    try {
      const scanned = new URL(result.data);
      const expectedStage =
        action.action === "verify_pickup" ? "pickup" : "delivery";
      const scannedCode = scanned.searchParams.get("code");
      if (
        scanned.protocol !== "onya:" ||
        scanned.hostname !== "handoff" ||
        scanned.searchParams.get("requestId") !== id ||
        scanned.searchParams.get("stage") !== expectedStage ||
        !scannedCode ||
        !/^\d{6}$/.test(scannedCode)
      ) {
        throw new Error("This QR belongs to a different delivery or handoff.");
      }
      setPin(scannedCode);
      setScannerOpen(false);
      setError(null);
    } catch (caught) {
      setScannerOpen(false);
      setError(
        caught instanceof Error
          ? caught.message
          : "The handoff QR could not be read.",
      );
    }
  }

  async function chooseEvidencePhoto(
    stage: DeliveryEvidenceStage,
    source: "camera" | "library" = Platform.OS === "web" ? "library" : "camera",
  ) {
    if (!id) return;
    setError(null);
    const usesLibrary = Platform.OS === "web" || source === "library";
    const permission = usesLibrary
      ? await ImagePicker.requestMediaLibraryPermissionsAsync()
      : await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      const permissionMessage = usesLibrary
        ? "Photo library access is required to choose delivery evidence."
        : "Camera access is required to capture delivery evidence.";
      setError(permissionMessage);
      if (Platform.OS !== "web") {
        Alert.alert("PHOTO ACCESS NEEDED", permissionMessage, [
          { text: "CANCEL", style: "cancel" },
          {
            text: "OPEN SETTINGS",
            onPress: () => void NativeLinking.openSettings(),
          },
        ]);
      }
      return;
    }
    const result = usesLibrary
      ? await ImagePicker.launchImageLibraryAsync({
        allowsMultipleSelection: false,
        base64: Platform.OS !== "web",
        mediaTypes: ["images"],
        quality: 0.72,
        selectionLimit: 1,
      })
      : await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        base64: true,
        cameraType: ImagePicker.CameraType.back,
        mediaTypes: ["images"],
        quality: 0.72,
      });
    if (result.canceled || !result.assets[0]) return;

    setWorking("evidence-photo");
    try {
      await uploadDeliveryPhoto({
        asset: result.assets[0],
        note: evidenceNote,
        requestId: id,
        stage,
      });
      setEvidenceNote("");
      setEvidence(await listDeliveryEvidence(id));
    } catch (caught) {
      const photoError = caught instanceof Error
        ? caught.message
        : "Evidence upload failed";
      setError(photoError);
      if (Platform.OS !== "web") {
        Alert.alert("PHOTO COULD NOT BE ADDED", photoError);
      }
    } finally {
      setWorking(null);
    }
  }

  async function saveTemperature(stage: "pickup" | "delivery") {
    if (!id) return;
    const temperatureC = Number(temperature);
    if (!Number.isFinite(temperatureC) || temperatureC < -30 || temperatureC > 50) {
      setError("Enter a temperature between -30°C and 50°C.");
      return;
    }

    setWorking("evidence-temperature");
    setError(null);
    try {
      const saved = await recordDeliveryTemperature({
        note: evidenceNote,
        requestId: id,
        stage,
        temperatureC,
      });
      setEvidence((current) => [
        { ...saved, signed_url: null },
        ...current.filter((item) => item.id !== saved.id),
      ]);
      setEvidenceNote("");
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Temperature save failed",
      );
    } finally {
      setWorking(null);
    }
  }

  function beginEvidenceEdit(item: DeliveryEvidence) {
    setEditingEvidenceId(item.id);
    setEditingEvidenceNote(item.note ?? "");
    setEditingEvidenceTemperature(
      item.temperature_c == null ? "" : String(Number(item.temperature_c)),
    );
    setEvidenceSuccess(null);
    setEvidenceError(null);
    setError(null);
  }

  function cancelEvidenceEdit() {
    setEditingEvidenceId(null);
    setEditingEvidenceNote("");
    setEditingEvidenceTemperature("");
  }

  async function saveEvidenceEdit(item: DeliveryEvidence) {
    const temperatureC = item.evidence_type === "temperature"
      ? Number(editingEvidenceTemperature)
      : null;
    if (
      item.evidence_type === "temperature" &&
      (temperatureC == null ||
        !Number.isFinite(temperatureC) ||
        temperatureC < -30 ||
        temperatureC > 50)
    ) {
      setEvidenceError("Enter a temperature between -30°C and 50°C.");
      return;
    }

    setWorking(`evidence-edit-${item.id}`);
    setEvidenceSuccess(null);
    setEvidenceError(null);
    try {
      const updated = await updateDeliveryEvidence({
        evidenceId: item.id,
        note: editingEvidenceNote,
        temperatureC,
      });
      setEvidence((current) =>
        current.map((evidenceItem) =>
          evidenceItem.id === updated.id
            ? { ...updated, signed_url: evidenceItem.signed_url }
            : evidenceItem,
        ),
      );
      cancelEvidenceEdit();
      setEvidenceSuccess(
        item.evidence_type === "temperature"
          ? "Temperature and note updated"
          : "Photo note updated",
      );
    } catch (caught) {
      setEvidenceError(errorMessage(caught, "Evidence update failed"));
    } finally {
      setWorking(null);
    }
  }

  function confirmEvidenceRemoval(item: DeliveryEvidence) {
    const noun = item.evidence_type === "temperature"
      ? "temperature reading"
      : `${item.stage} photo`;
    const message =
      `This removes the ${noun} from the shared proof timeline. ` +
      "The correction will remain in the delivery audit history.";
    const remove = () => void removeEvidence(item, noun);

    if (Platform.OS === "web" && typeof globalThis.confirm === "function") {
      if (globalThis.confirm(`Remove ${noun}?\n\n${message}`)) remove();
      return;
    }

    Alert.alert(`Remove ${noun}?`, message, [
      { text: "Keep it", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: remove },
    ]);
  }

  async function removeEvidence(item: DeliveryEvidence, noun: string) {
    setWorking(`evidence-remove-${item.id}`);
    setEvidenceSuccess(null);
    setEvidenceError(null);
    try {
      await removeDeliveryEvidence(item);
      setEvidence((current) =>
        current.filter((evidenceItem) => evidenceItem.id !== item.id),
      );
      if (editingEvidenceId === item.id) cancelEvidenceEdit();
      setEvidenceSuccess(`${sentenceCase(noun)} removed`);
    } catch (caught) {
      setEvidenceError(
        errorMessage(caught, "Evidence could not be removed"),
      );
    } finally {
      setWorking(null);
    }
  }

  async function saveRecipientSignature(dataUrl: string) {
    if (!id) return;
    setWorking("evidence-signature");
    setError(null);
    try {
      await uploadDeliverySignature({
        dataUrl,
        note: evidenceNote,
        recipientName,
        requestId: id,
      });
      setEvidenceNote("");
      setRecipientName("");
      setSignatureOpen(false);
      setEvidence(await listDeliveryEvidence(id));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Signature upload failed",
      );
    } finally {
      setWorking(null);
    }
  }

  async function openDeliveryReceipt() {
    if (!workspace) return;
    setWorking("receipt");
    setError(null);
    try {
      await shareDeliveryReceipt(workspace, evidence);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Receipt export failed",
      );
    } finally {
      setWorking(null);
    }
  }

  if (loading && !workspace) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loading}>
          <ActivityIndicator color={palette.brand} />
        </View>
      </SafeAreaView>
    );
  }

  if (!workspace) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loading}>
          <Text style={styles.emptyTitle}>Delivery unavailable</Text>
          <Text style={styles.error}>{error ?? "This delivery could not be opened."}</Text>
          <Pressable onPress={() => router.replace("/")} style={styles.secondaryAction}>
            <Text style={styles.secondaryActionText}>Return home</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const isActive = !["completed", "cancelled", "disputed"].includes(
    workspace.delivery_state,
  );
  const showsPickupCode =
    workspace.my_role === "customer" &&
    workspace.delivery_state === "ready_for_pickup";
  const showsDeliveryCode =
    workspace.my_role === "customer" &&
    ["in_transit", "arriving"].includes(workspace.delivery_state);
  const evidenceStage = evidenceStageForState(workspace.delivery_state);
  const handoffStage = showsPickupCode ? "pickup" : "delivery";
  const handoffQrValue =
    handoffCode && id
      ? `onya://handoff?requestId=${encodeURIComponent(id)}` +
        `&stage=${handoffStage}&code=${handoffCode}`
      : null;
  const canCaptureEvidence =
    workspace.my_role === "carrier" &&
    !["cancelled", "disputed"].includes(workspace.delivery_state) &&
    (evidenceStage === "pickup" ||
      ["arriving", "delivered_pending_confirmation", "completed"].includes(
        workspace.delivery_state,
      ));
  const activeWaypointProgress = nextWaypoint
    ? waypointProgressById.get(nextWaypoint.id) ?? null
    : null;
  const canRunWaypoint =
    workspace.my_role === "carrier" &&
    workspace.delivery_state === "in_transit" &&
    nextWaypoint != null;

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.surface}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View style={styles.shell}>
        <ScrollView
          contentContainerStyle={[
            styles.page,
            { paddingBottom: 24, paddingTop: 6 },
          ]}
          keyboardShouldPersistTaps="handled"
          ref={workspaceScrollRef}
        >
        <View style={styles.topBar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace("/")}
            style={styles.backAction}
          >
            <Ionicons color={palette.ink} name="arrow-back-outline" size={22} />
            <Text style={styles.backText}>Home</Text>
          </Pressable>
          <Text style={styles.brand}>ONYA</Text>
        </View>

        <View style={styles.hero}>
          <Text style={styles.kicker}>{workspace.my_role === "carrier" ? "Carrier workspace" : "Customer workspace"}</Text>
          <Text style={styles.status}>{stateLabels[workspace.delivery_state]}</Text>
          <Text style={styles.title}>{workspace.item_name ?? "Delivery"}</Text>
          <Text style={styles.route}>
            {workspace.pickup_town} → {workspace.destination_town}
          </Text>
        </View>

        {action || waitingStep ? (
          <View style={styles.nextStepCard}>
            <View style={styles.nextStepCopy}>
              <Text style={styles.nextStepEyebrow}>Next step</Text>
              <Text style={styles.nextStepTitle}>
                {action?.title ?? waitingStep?.title}
              </Text>
              <Text numberOfLines={2} style={styles.nextStepHelp}>
                {action?.help ?? waitingStep?.help}
              </Text>
            </View>
            {action ? (
              <Pressable
                accessibilityRole="button"
                disabled={Boolean(working)}
                onPress={() => {
                  if (action.requiresPin || !hasRequiredHandoffPhoto) {
                    workspaceScrollRef.current?.scrollTo({
                      animated: true,
                      y: Math.max(0, actionPanelYRef.current - 16),
                    });
                    return;
                  }
                  void runAction(action.action);
                }}
                style={styles.nextStepAction}
              >
                <Text style={styles.nextStepActionText}>
                  {action.requiresPin || !hasRequiredHandoffPhoto
                    ? "Open step"
                    : action.label}
                </Text>
                <Ionicons color={palette.white} name="arrow-forward" size={19} />
              </Pressable>
            ) : (
              <View style={styles.nextStepWaiting}>
                <Ionicons color={palette.ink} name="time-outline" size={18} />
                <Text style={styles.nextStepWaitingText}>Waiting</Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={styles.liveMap}>
          <RouteMap
            currentLocation={
              liveLocation
                ? {
                    latitude: liveLocation.latitude,
                    longitude: liveLocation.longitude,
                  }
                : null
            }
            destinationLabel={`${workspace.destination_town} delivery`}
            geometry={routeGeometry}
            onLoad={() => undefined}
            originLabel={`${workspace.pickup_town} pickup`}
            originName={workspace.pickup_contact_name}
            title={`Live route from ${workspace.pickup_town} to ${workspace.destination_town}`}
            url={mapUrl}
          />
          <View style={styles.liveMapBadge}>
            <View style={[styles.liveMapDot, !isFreshLocation(workspace.location_updated_at) && { backgroundColor: palette.muted }]} />
            <Text style={styles.liveMapBadgeText}>
              {isFreshLocation(workspace.location_updated_at) ? "Live position" : workspace.location_updated_at ? "Last known location" : "Route preview"}
            </Text>
          </View>
          {routeDistance && routeDuration ? (
            <View style={styles.routeMetricBadge}>
              <Text style={styles.routeMetricText}>
                {routeDistance} · {routeDuration}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.controlSheet}>
          <View style={styles.etaRow}>
            <View style={styles.etaCopy}>
              <Text style={styles.etaLabel}>Estimated arrival</Text>
              <Text style={styles.etaValue}>
                {isFreshLocation(workspace.location_updated_at) && workspace.eta_minutes != null
                  ? `${workspace.eta_minutes} min`
                  : nextMilestone(workspace.delivery_state)}
              </Text>
              <Text style={styles.etaMeta}>
                {workspace.location_updated_at
                  ? relativeTime(workspace.location_updated_at)
                  : "Updates when the carrier shares location"}
              </Text>
            </View>
            <View style={styles.stateStamp}>
              <Text style={styles.stateStampIndex}>
                {String(Math.max(1, activeSteps.indexOf(workspace.delivery_state) + 1)).padStart(2, "0")}
              </Text>
              <Text style={styles.stateStampMeta}>delivery stage / 7</Text>
            </View>
          </View>

          <DeliveryProgress state={workspace.delivery_state} />

          <View style={styles.controlActions}>
            <ControlAction
              icon="navigate-outline"
              label="Navigate"
              onPress={openNavigation}
            />
            <ControlAction
              icon="chatbubble-outline"
              label="Message"
              onPress={() => { setMessagesOpen(true); requestAnimationFrame(() => { workspaceScrollRef.current?.scrollTo({ y: messagesYRef.current, animated: true }); messageInputRef.current?.focus(); }); }}
            />
            <ControlAction
              icon="share-outline"
              label="Share"
              onPress={() => void shareDelivery()}
            />
            <ControlAction
              icon="help-circle-outline"
              label="Help"
              onPress={openHelp}
            />
          </View>
        </View>


        <View style={styles.participantGrid}>
          <DataCell label="Customer" value={workspace.customer_name} />
          <DataCell label="Carrier" value={workspace.carrier_name} />
          <DataCell
            label="Protected payment"
            value={`${money(workspace.assigned_amount_cents)} · ${sentenceCase(workspace.payment_state)}`}
          />
          <DataCell
            label={workspace.my_role === "carrier" ? "Your earning" : "Platform fee"}
            value={money(
              workspace.my_role === "carrier"
                ? workspace.carrier_earning_cents
                : workspace.platform_fee_cents,
            )}
          />
        </View>

        <SectionTitle index="1" title="Handoff details" />
        <View style={styles.addressGrid}>
          <AddressBlock
            address={workspace.pickup_address_line}
            contact={workspace.pickup_contact_name}
            label="Collect"
            town={workspace.pickup_town}
          />
          <AddressBlock
            address={workspace.destination_address_line}
            contact={workspace.destination_contact_name}
            label="Deliver"
            town={workspace.destination_town}
          />
        </View>

        {routeWaypoints.length > 0 ? (
          <View style={styles.itineraryPanel}>
            <View style={styles.itineraryHeader}>
              <View>
                <Text style={styles.itineraryKicker}>MULTI-STOP RUN</Text>
                <Text style={styles.itineraryTitle}>
                  {routeWaypoints.length + 2} STOPS IN ORDER
                </Text>
              </View>
              <Ionicons color={palette.cobalt} name="git-branch-outline" size={26} />
            </View>
            <ItineraryStop
              index={1}
              label="PICKUP"
              meta={workspace.pickup_address_line}
              town={workspace.pickup_town}
            />
            {routeWaypoints.map((waypoint, index) => (
              <ItineraryStop
                index={index + 2}
                key={waypoint.id}
                label={`STOP ${index + 1} · ${waypoint.contact_name}`}
                meta={waypoint.address_line}
                status={waypointProgressById.get(waypoint.id)?.status ?? "pending"}
                town={waypoint.town}
              />
            ))}
            <ItineraryStop
              index={routeWaypoints.length + 2}
              label="FINAL DELIVERY"
              meta={workspace.destination_address_line}
              town={workspace.destination_town}
            />
          </View>
        ) : null}

        {waypointSuccess ? (
          <View style={styles.waypointSuccess}>
            <Ionicons color={palette.white} name="checkmark-circle" size={24} />
            <Text style={styles.waypointSuccessText}>{waypointSuccess}</Text>
          </View>
        ) : null}

        {canRunWaypoint && nextWaypoint ? (
          <View style={styles.waypointActionPanel}>
            {activeWaypointProgress?.status === "pending" &&
            activeWaypointProgress.proximity_status !== "unknown" ? (
              <View
                style={[
                  styles.waypointProximity,
                  activeWaypointProgress.proximity_status === "at_stop" &&
                    styles.waypointProximityAtStop,
                ]}
              >
                <Ionicons
                  color={palette.white}
                  name={activeWaypointProgress.proximity_status === "at_stop"
                    ? "navigate-circle"
                    : "radio"}
                  size={22}
                />
                <View style={styles.waypointProximityCopy}>
                  <Text style={styles.waypointProximityTitle}>
                    {activeWaypointProgress.proximity_status === "at_stop"
                      ? "YOU'RE AT THIS STOP"
                      : activeWaypointProgress.proximity_status === "nearby"
                        ? "STOP IS WITHIN 1 KM"
                        : "LIVE APPROACH TRACKING"}
                  </Text>
                  <Text style={styles.waypointProximityMeta}>
                    {activeWaypointProgress.proximity_status === "at_stop"
                      ? "CONFIRM ARRIVAL WHEN PARKED SAFELY"
                      : "ETA UPDATES WITH YOUR LOCATION"}
                  </Text>
                </View>
              </View>
            ) : null}
            <Text style={styles.waypointActionKicker}>
              {activeWaypointProgress?.status === "arrived"
                ? "ARRIVAL RECORDED"
                : `NEXT STOP · ${String(nextWaypoint.stop_order).padStart(2, "0")}`}
            </Text>
            <Text style={styles.waypointActionTitle}>
              {nextWaypoint.town.toUpperCase()}
            </Text>
            <Text style={styles.waypointActionAddress}>
              {nextWaypoint.address_line} · {nextWaypoint.contact_name}
            </Text>
            {activeWaypointProgress?.status === "pending" ? (
              <View style={styles.waypointIntelligenceRow}>
                <View style={styles.waypointIntelligenceCell}>
                  <Text style={styles.waypointIntelligenceLabel}>PLANNED</Text>
                  <Text style={styles.waypointIntelligenceValue}>
                    {formatClock(activeWaypointProgress.planned_arrival_at)}
                  </Text>
                </View>
                <View style={styles.waypointIntelligenceCell}>
                  <Text style={styles.waypointIntelligenceLabel}>LIVE ETA</Text>
                  <Text style={styles.waypointIntelligenceValue}>
                    {activeWaypointProgress.eta_minutes != null
                      ? `${activeWaypointProgress.eta_minutes} MIN`
                      : "WAITING"}
                  </Text>
                </View>
                <View style={styles.waypointIntelligenceCell}>
                  <Text style={styles.waypointIntelligenceLabel}>DISTANCE</Text>
                  <Text style={styles.waypointIntelligenceValue}>
                    {formatLiveDistance(activeWaypointProgress.distance_meters)}
                  </Text>
                </View>
              </View>
            ) : null}
            {activeWaypointProgress?.status === "pending" &&
            activeWaypointProgress.late_minutes > 0 ? (
              <View style={styles.waypointLateAlert}>
                <Ionicons color={palette.white} name="alert-circle" size={19} />
                <Text style={styles.waypointLateAlertText}>
                  {formatDelay(activeWaypointProgress.late_minutes)} BEHIND PLAN · CUSTOMER CAN SEE THE UPDATED ETA
                </Text>
              </View>
            ) : null}
            {activeException ? (
              <View
                style={[
                  styles.operationsRecovery,
                  activeException.status === "acknowledged" &&
                    styles.operationsRecoveryAcknowledged,
                ]}
              >
                <Ionicons
                  color={palette.black}
                  name="shield-checkmark-outline"
                  size={22}
                />
                <View style={styles.operationsRecoveryCopy}>
                  <Text style={styles.operationsRecoveryTitle}>
                    {activeException.status === "acknowledged"
                      ? "ONYA OPERATIONS IS ON IT"
                      : "OPERATIONS ALERT ACTIVE"}
                  </Text>
                  <Text style={styles.operationsRecoveryDetail}>
                    {activeException.detail}
                  </Text>
                </View>
              </View>
            ) : null}
            {nextWaypoint.instructions ? (
              <Text style={styles.waypointActionInstructions}>
                {nextWaypoint.instructions}
              </Text>
            ) : null}
            <Pressable
              disabled={working != null}
              onPress={() =>
                activeWaypointProgress?.status === "arrived"
                  ? void completeWaypoint(nextWaypoint)
                  : void markWaypointArrived(nextWaypoint)
              }
              style={[
                styles.waypointActionButton,
                activeWaypointProgress?.status === "arrived" &&
                  styles.waypointActionButtonComplete,
                working != null && styles.actionMuted,
              ]}
            >
              {working?.includes(nextWaypoint.id) ? (
                <ActivityIndicator color={palette.white} />
              ) : (
                <>
                  <Ionicons
                    color={palette.white}
                    name={activeWaypointProgress?.status === "arrived"
                      ? "camera"
                      : "location"}
                    size={21}
                  />
                  <Text style={styles.waypointActionButtonText}>
                    {activeWaypointProgress?.status === "arrived"
                      ? "ADD PROOF & COMPLETE STOP"
                      : "MARK ARRIVED"}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        ) : routeWaypoints.length > 0 && allWaypointsCompleted ? (
          <View style={styles.waypointAllComplete}>
            <Ionicons color={palette.white} name="flag" size={22} />
            <View>
              <Text style={styles.waypointAllCompleteTitle}>ALL STOPS COMPLETE</Text>
              <Text style={styles.waypointAllCompleteMeta}>FINAL ARRIVAL IS UNLOCKED</Text>
            </View>
          </View>
        ) : null}

        {preferences ? (
          <View style={styles.preferencePanel}>
            <View style={styles.preferenceHeading}>
              <View style={styles.preferenceIcon}>
                <Ionicons
                  color={palette.white}
                  name={
                    preferences.handoff_method === "hand_to_me"
                      ? "hand-left-outline"
                      : "lock-closed-outline"
                  }
                  size={24}
                />
              </View>
              <View style={styles.preferenceCopy}>
                <Text style={styles.preferenceTitle}>
                  {preferences.handoff_method === "hand_to_me"
                    ? "HAND TO RECEIVER"
                    : `LEAVE AT ${formatDropoff(preferences.dropoff_location)}`}
                </Text>
                <Text style={styles.preferenceMeta}>
                  {preferences.delivery_photo_required
                    ? "DELIVERY PHOTO REQUIRED"
                    : "DELIVERY PHOTO OPTIONAL"}
                  {" · "}
                  CONTACT BY {preferences.contact_preference.toUpperCase()}
                </Text>
              </View>
            </View>
            {preferences.delivery_instructions ? (
              <Text style={styles.preferenceInstructions}>
                {preferences.delivery_instructions}
              </Text>
            ) : null}
          </View>
        ) : null}

        {showsPickupCode || showsDeliveryCode ? (
          <View style={styles.codePanel}>
            <Text style={styles.codeEyebrow}>SINGLE-USE HANDOFF CODE</Text>
            <View style={styles.codeContent}>
              <View style={styles.codeCopy}>
                <Text style={styles.codeValue}>{handoffCode ?? "••••••"}</Text>
                <Text style={styles.codeStage}>{handoffStage.toUpperCase()}</Text>
              </View>
              {handoffQrValue ? (
                <View style={styles.qrFrame}>
                  <QRCode
                    backgroundColor={palette.white}
                    color={palette.black}
                    size={118}
                    value={handoffQrValue}
                  />
                </View>
              ) : null}
            </View>
            <Text style={styles.codeHelp}>
              Let the carrier scan this QR at the handoff. The six-digit code is
              available as a private fallback.
            </Text>
          </View>
        ) : null}

        {action ? (
          <View
            onLayout={(event) => {
              actionPanelYRef.current = event.nativeEvent.layout.y;
            }}
            style={styles.actionPanel}
          >
            <Text style={styles.actionTitle}>{action.title}</Text>
            <Text style={styles.actionHelp}>{action.help}</Text>
            {action.requiresPin ? (
              <>
                <TextInput
                  accessibilityLabel={action.pinLabel}
                  inputMode="numeric"
                  maxLength={6}
                  onChangeText={setPin}
                  placeholder="6-digit code"
                  placeholderTextColor={palette.subtle}
                  style={styles.pinInput}
                  value={pin}
                />
                {handoffError ? (
                  <View
                    accessibilityLiveRegion="assertive"
                    style={styles.handoffError}
                  >
                    <Ionicons
                      color={palette.danger}
                      name="close-circle"
                      size={20}
                    />
                    <View style={styles.handoffFeedbackCopy}>
                      <Text style={styles.handoffErrorTitle}>
                        CODE NOT VERIFIED
                      </Text>
                      <Text style={styles.handoffErrorText}>{handoffError}</Text>
                    </View>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void openHandoffScanner()}
                  style={styles.scanAction}
                >
                  <Ionicons color={palette.white} name="scan-outline" size={22} />
                  <Text style={styles.scanActionText}>SCAN HANDOFF QR</Text>
                </Pressable>
                {scannerOpen ? (
                  <View style={styles.scannerPanel}>
                    <CameraView
                      barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                      onBarcodeScanned={scanHandoffCode}
                      style={styles.scannerCamera}
                    />
                    <View pointerEvents="none" style={styles.scannerGuide} />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setScannerOpen(false)}
                      style={styles.scannerClose}
                    >
                      <Text style={styles.scannerCloseText}>CLOSE SCANNER</Text>
                    </Pressable>
                  </View>
                ) : null}
              </>
            ) : null}
            {requiredPhotoStage && !hasRequiredHandoffPhoto ? (
              <View style={styles.photoRequirement}>
                <View style={styles.photoRequirementCopy}>
                  <Ionicons color={palette.coral} name="camera-outline" size={24} />
                  <View style={styles.photoRequirementText}>
                    <Text style={styles.photoRequirementTitle}>
                      {requiredPhotoStage.toUpperCase()} PHOTO REQUIRED
                    </Text>
                    <Text style={styles.photoRequirementHelp}>
                      Add condition proof before verifying this handoff.
                    </Text>
                  </View>
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={Boolean(working)}
                  onPress={() => void chooseEvidencePhoto(requiredPhotoStage)}
                  style={styles.photoRequirementAction}
                >
                  <Text style={styles.photoRequirementActionText}>
                    TAKE {requiredPhotoStage.toUpperCase()} PHOTO
                  </Text>
                  <Ionicons color={palette.white} name="camera" size={20} />
                </Pressable>
                {Platform.OS !== "web" ? (
                  <Pressable
                    accessibilityRole="button"
                    disabled={Boolean(working)}
                    onPress={() =>
                      void chooseEvidencePhoto(requiredPhotoStage, "library")
                    }
                    style={styles.photoLibraryAction}
                  >
                    <Text style={styles.photoLibraryActionText}>
                      CHOOSE EXISTING PHOTO
                    </Text>
                  </Pressable>
                ) : null}
                {error ? (
                  <Text style={styles.photoRequirementError}>{error}</Text>
                ) : null}
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={
                Boolean(working) ||
                !hasRequiredHandoffPhoto ||
                (action.requiresPin && pin.length !== 6)
              }
              onPress={() => void runAction(action.action)}
              style={({ pressed }) => [
                styles.primaryAction,
                (pressed || Boolean(working) ||
                  !hasRequiredHandoffPhoto ||
                  (action.requiresPin && pin.length !== 6)) &&
                  styles.actionMuted,
              ]}
            >
              {working === action.action ? (
                <ActivityIndicator color={palette.white} />
              ) : (
                <>
                  <Text style={styles.primaryActionText}>{action.label}</Text>
                  <Ionicons color={palette.white} name="arrow-forward-outline" size={24} />
                </>
              )}
            </Pressable>
          </View>
        ) : null}

        {handoffSuccess ? (
          <View
            accessibilityLiveRegion="assertive"
            style={styles.handoffSuccess}
          >
            <View style={styles.handoffSuccessIcon}>
              <Ionicons color={palette.cobalt} name="checkmark" size={26} />
            </View>
            <View style={styles.handoffFeedbackCopy}>
              <Text style={styles.handoffSuccessTitle}>
                Great — {handoffSuccess} verified!
              </Text>
              <Text style={styles.handoffSuccessText}>
                {handoffSuccess === "pickup"
                  ? "Collection is confirmed. You can now start the run."
                  : "The receiver code is correct and the handoff is recorded."}
              </Text>
            </View>
          </View>
        ) : null}

        {workspace.delivery_state === "completed" ? (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={Boolean(working)}
              onPress={() => void openDeliveryReceipt()}
              style={[styles.receiptAction, Boolean(working) && styles.actionMuted]}
            >
              <Ionicons color={palette.white} name="receipt-outline" size={22} />
              <Text style={styles.receiptActionText}>
                {working === "receipt"
                  ? "Preparing receipt"
                  : Platform.OS === "web"
                    ? "Print delivery receipt"
                    : "Share delivery receipt"}
              </Text>
            </Pressable>
            <Link
              asChild
              href={{
                pathname: "/reviews/[requestId]",
                params: { requestId: workspace.request_id },
              }}
            >
              <Pressable accessibilityRole="link" style={styles.reviewAction}>
                <Text style={styles.reviewActionText}>Leave or view review</Text>
                <Ionicons color={palette.white} name="arrow-forward-outline" size={24} />
              </Pressable>
            </Link>
          </>
        ) : null}

        <SectionTitle index="2" title="Delivery evidence" />
        <View style={styles.evidenceIntro}>
          <View style={styles.evidenceIntroIcon}>
            <Ionicons color={palette.white} name="shield-checkmark-outline" size={28} />
          </View>
          <View style={styles.evidenceIntroCopy}>
            <Text style={styles.evidenceIntroTitle}>Shared proof timeline</Text>
            <Text style={styles.evidenceIntroMeta}>
              Photos and condition readings are private to both delivery participants.
            </Text>
          </View>
          <Text style={styles.evidenceCount}>{evidence.length}</Text>
        </View>

        {evidenceSuccess ? (
          <View accessibilityLiveRegion="polite" style={styles.evidenceSuccess}>
            <Ionicons color={palette.success} name="checkmark-circle" size={22} />
            <Text style={styles.evidenceSuccessText}>{evidenceSuccess}</Text>
          </View>
        ) : null}
        {evidenceError ? (
          <View accessibilityLiveRegion="assertive" style={styles.evidenceError}>
            <Ionicons color={palette.danger} name="alert-circle" size={22} />
            <Text style={styles.evidenceErrorText}>{evidenceError}</Text>
          </View>
        ) : null}

        {canCaptureEvidence ? (
          <View style={styles.evidenceCapture}>
            <View style={styles.evidenceStageRow}>
              <Text style={styles.evidenceStageLabel}>
                {sentenceCase(evidenceStage)} proof
              </Text>
              <Text style={styles.evidenceStageMeta}>Carrier capture</Text>
            </View>
            <TextInput
              accessibilityLabel="Evidence note"
              maxLength={500}
              onChangeText={setEvidenceNote}
              placeholder="Optional condition or handoff note"
              placeholderTextColor={palette.subtle}
              style={styles.evidenceNoteInput}
              value={evidenceNote}
            />
            <View style={styles.evidenceActions}>
              <Pressable
                accessibilityRole="button"
                disabled={Boolean(working)}
                onPress={() => void chooseEvidencePhoto(evidenceStage)}
                style={[styles.evidencePhotoAction, Boolean(working) && styles.actionMuted]}
              >
                {working === "evidence-photo" ? (
                  <ActivityIndicator color={palette.white} />
                ) : (
                  <>
                    <Ionicons color={palette.white} name="camera-outline" size={22} />
                    <Text style={styles.evidencePhotoText}>Capture photo</Text>
                  </>
                )}
              </Pressable>
              <View style={styles.temperatureEntry}>
                <TextInput
                  accessibilityLabel="Cargo temperature"
                  inputMode="decimal"
                  maxLength={6}
                  onChangeText={setTemperature}
                  style={styles.temperatureInput}
                  value={temperature}
                />
                <Text style={styles.temperatureUnit}>°C</Text>
                <Pressable
                  accessibilityLabel="Save temperature"
                  accessibilityRole="button"
                  disabled={Boolean(working)}
                  onPress={() => void saveTemperature(evidenceStage)}
                  style={[styles.temperatureSave, Boolean(working) && styles.actionMuted]}
                >
                  {working === "evidence-temperature" ? (
                    <ActivityIndicator color={palette.black} />
                  ) : (
                    <Ionicons color={palette.black} name="add-outline" size={23} />
                  )}
                </Pressable>
              </View>
            </View>
            {evidenceStage === "delivery" ? (
              <View style={styles.signatureCapture}>
                <TextInput
                  accessibilityLabel="Recipient name"
                  maxLength={120}
                  onChangeText={setRecipientName}
                  placeholder="Recipient's full name"
                  placeholderTextColor={palette.subtle}
                  style={styles.recipientNameInput}
                  value={recipientName}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={Boolean(working)}
                  onPress={() => setSignatureOpen((current) => !current)}
                  style={[
                    styles.signatureAction,
                    Boolean(working) && styles.actionMuted,
                  ]}
                >
                  <Ionicons color={palette.white} name="create-outline" size={22} />
                  <Text style={styles.signatureActionText}>
                    {signatureOpen ? "Close signature pad" : "Capture recipient signature"}
                  </Text>
                </Pressable>
                {signatureOpen ? (
                  <View style={styles.signaturePad}>
                    <SignatureCanvas
                      backgroundColor={palette.white}
                      clearText="CLEAR"
                      confirmText="SAVE SIGNATURE"
                      descriptionText="SIGN INSIDE THE BOX"
                      imageType="image/png"
                      onEmpty={() => setError("Ask the recipient to sign before saving.")}
                      onOK={(dataUrl) => void saveRecipientSignature(dataUrl)}
                      penColor={palette.black}
                      ref={signatureRef}
                      webStyle=".m-signature-pad--footer { margin: 8px 12px; }"
                    />
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <Disclosure title="View saved evidence" summary={`${evidence.length} photos, readings and signatures`}>
        <View style={styles.evidenceList}>
          {evidence.length === 0 ? (
            <Text style={styles.emptyEvidence}>No delivery evidence captured yet</Text>
          ) : (
            evidence.map((item) => {
              const canManageItem =
                workspace.my_role === "carrier" &&
                item.uploader_id === session?.user.id &&
                item.evidence_type !== "signature";
              const isEditing = editingEvidenceId === item.id;
              const itemIsWorking =
                working === `evidence-edit-${item.id}` ||
                working === `evidence-remove-${item.id}`;
              return (
              <View key={item.id} style={styles.evidenceCard}>
                <View style={styles.evidenceCardMain}>
                {item.signed_url ? (
                  <Image
                    accessibilityLabel={`${item.stage} delivery evidence`}
                    resizeMode={item.evidence_type === "signature" ? "contain" : "cover"}
                    source={{ uri: item.signed_url }}
                    style={[
                      styles.evidenceImage,
                      item.evidence_type === "signature"
                        ? styles.signatureEvidenceImage
                        : null,
                    ]}
                  />
                ) : (
                  <View style={styles.temperatureReading}>
                    <Ionicons color={palette.cobalt} name="thermometer-outline" size={27} />
                    <Text style={styles.temperatureValue}>
                      {Number(item.temperature_c).toFixed(1)}°C
                    </Text>
                  </View>
                )}
                <View style={styles.evidenceCardCopy}>
                  <View style={styles.evidenceCardHeading}>
                    <View style={styles.evidenceHeadingCopy}>
                      <Text style={styles.evidenceType}>
                        {sentenceCase(item.stage)} {sentenceCase(item.evidence_type)}
                      </Text>
                      <Text style={styles.evidenceTime}>
                        {new Intl.DateTimeFormat("en-AU", {
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          month: "short",
                        }).format(new Date(item.captured_at))}
                      </Text>
                    </View>
                    {canManageItem && !isEditing ? (
                      <View style={styles.evidenceManageActions}>
                        <Pressable
                          accessibilityLabel={
                            item.evidence_type === "temperature"
                              ? "Edit temperature reading"
                              : "Edit evidence note"
                          }
                          accessibilityRole="button"
                          disabled={itemIsWorking}
                          hitSlop={6}
                          onPress={() => beginEvidenceEdit(item)}
                          style={styles.evidenceEditAction}
                        >
                          <Ionicons color={palette.muted} name="pencil-outline" size={17} />
                        </Pressable>
                        <Pressable
                          accessibilityLabel={`Remove ${sentenceCase(item.evidence_type)}`}
                          accessibilityRole="button"
                          disabled={itemIsWorking}
                          hitSlop={6}
                          onPress={() => confirmEvidenceRemoval(item)}
                          style={styles.evidenceRemoveAction}
                        >
                          {working === `evidence-remove-${item.id}` ? (
                            <ActivityIndicator color={palette.danger} size="small" />
                          ) : (
                            <Ionicons color={palette.danger} name="trash-outline" size={17} />
                          )}
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.evidenceBy}>
                    {item.uploader_id === session?.user.id ? "Captured by you" : "Participant proof"}
                  </Text>
                  {item.note ? <Text style={styles.evidenceNote}>{item.note}</Text> : null}
                </View>
                </View>
                {canManageItem && isEditing ? (
                  <View style={styles.evidenceEditor}>
                    {item.evidence_type === "temperature" ? (
                      <View style={styles.evidenceTemperatureEditor}>
                        <TextInput
                          accessibilityLabel="Edit cargo temperature"
                          inputMode="decimal"
                          maxLength={6}
                          onChangeText={setEditingEvidenceTemperature}
                          style={styles.evidenceEditTemperatureInput}
                          value={editingEvidenceTemperature}
                        />
                        <Text style={styles.evidenceEditTemperatureUnit}>°C</Text>
                      </View>
                    ) : null}
                    <TextInput
                      accessibilityLabel="Edit evidence note"
                      maxLength={500}
                      multiline
                      onChangeText={setEditingEvidenceNote}
                      placeholder="Add a note"
                      placeholderTextColor={palette.subtle}
                      style={styles.evidenceEditNoteInput}
                      value={editingEvidenceNote}
                    />
                    <View style={styles.evidenceEditorActions}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={itemIsWorking}
                        onPress={cancelEvidenceEdit}
                        style={styles.evidenceCancelAction}
                      >
                        <Text style={styles.evidenceCancelActionText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        disabled={itemIsWorking}
                        onPress={() => void saveEvidenceEdit(item)}
                        style={styles.evidenceSaveAction}
                      >
                        {working === `evidence-edit-${item.id}` ? (
                          <ActivityIndicator color={palette.white} />
                        ) : (
                          <>
                            <Ionicons color={palette.white} name="checkmark" size={18} />
                            <Text style={styles.evidenceSaveActionText}>Save changes</Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  </View>
                ) : null}
              </View>
              );
            })
          )}
        </View>

        </Disclosure>
        <Disclosure title="Location sharing details">
        <View style={styles.locationPanel}>
          <View style={styles.locationIcon}>
            <Ionicons color={palette.white} name="navigate-outline" size={28} />
          </View>
          <View style={styles.locationCopy}>
            <Text style={styles.locationTitle}>
              {workspace.location_updated_at
                ? isFreshLocation(workspace.location_updated_at) ? `${workspace.eta_minutes ?? "—"} MIN ESTIMATED` : "LAST KNOWN LOCATION"
                : workspace.delivery_state === "in_transit" ||
                    workspace.delivery_state === "arriving"
                  ? "WAITING FOR LOCATION"
                  : "LOCATION STARTS AFTER COLLECTION"}
            </Text>
            <Text style={styles.locationMeta}>
              {workspace.location_updated_at
                ? `${Number(workspace.latitude).toFixed(4)}, ${Number(workspace.longitude).toFixed(4)} · ${relativeTime(workspace.location_updated_at)}`
                : "No false position is shown when an update is unavailable."}
            </Text>
          </View>
        </View>
        {workspace.my_role === "carrier" &&
        ["in_transit", "arriving"].includes(workspace.delivery_state) ? (
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(working)}
            onPress={() => void toggleLocationTracking()}
            style={styles.locationAction}
          >
            <Ionicons
              color={palette.brand}
              name={trackingActive ? "stop-circle-outline" : "location-outline"}
              size={20}
            />
            <Text style={styles.locationActionText}>
              {trackingActive
                ? "STOP LIVE LOCATION SHARING"
                : "START LIVE LOCATION SHARING"}
            </Text>
          </Pressable>
        ) : null}
        <Text style={styles.adapterNote}>
          {trackingActive
            ? "LIVE GPS · UPDATES CONTINUE IN THE BACKGROUND AND RETRY AFTER SIGNAL LOSS"
            : "LOCATION IS PRIVATE TO THIS DELIVERY AND STOPS AUTOMATICALLY AT HANDOFF"}
        </Text>

        </Disclosure>
        <View onLayout={(event) => { messagesYRef.current = event.nativeEvent.layout.y; }}>
        <Disclosure title="Messages" summary={`${messages.length} messages · ${workspace.counterpart_name}`} expanded={messagesOpen} onExpandedChange={setMessagesOpen}>
        <View style={styles.messageList}>
          {messages.length === 0 ? (
            <Text style={styles.emptyMessage}>No messages yet</Text>
          ) : (
            messages.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.messageBubble,
                  item.message_type === "system"
                    ? styles.systemMessage
                    : item.sender_id === session?.user.id
                      ? styles.ownMessage
                      : styles.otherMessage,
                ]}
              >
                <Text
                  style={[
                    styles.messageAuthor,
                    item.message_type === "system" && styles.systemMessageText,
                  ]}
                >
                  {item.message_type === "system"
                    ? "ONYA SYSTEM"
                    : item.sender_id === session?.user.id
                      ? "YOU"
                      : workspace.counterpart_name.toUpperCase()}
                </Text>
                <Text
                  style={[
                    styles.messageBody,
                    item.message_type === "system" && styles.systemMessageText,
                  ]}
                >
                  {item.body}
                </Text>
                <Text
                  style={[
                    styles.messageTime,
                    item.message_type === "system" && styles.systemMessageMeta,
                  ]}
                >
                  {new Intl.DateTimeFormat("en-AU", {
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(item.created_at))}
                </Text>
              </View>
            ))
          )}
        </View>
        {workspace.delivery_state !== "cancelled" ? (
          <View style={styles.composer}>
            <TextInput
              accessibilityLabel="Message"
              maxLength={1000}
              multiline
              onChangeText={setMessage}
              placeholder="Write a delivery message…"
              placeholderTextColor={palette.subtle}
              style={styles.messageInput}
              value={message}
              ref={messageInputRef}
            />
            <Pressable
              accessibilityLabel="Send message"
              accessibilityRole="button"
              disabled={!message.trim() || Boolean(working)}
              onPress={() => void sendMessage()}
              style={[
                styles.sendAction,
                (!message.trim() || Boolean(working)) && styles.actionMuted,
              ]}
            >
              <Ionicons color={palette.white} name="send-outline" size={22} />
            </Pressable>
          </View>
        ) : null}

        </Disclosure>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {isActive ? (
          <Pressable
            accessibilityRole="button"
            disabled={Boolean(working)}
            onPress={() => void runAction("raise_dispute")}
            style={styles.disputeAction}
          >
            <Text style={styles.disputeText}>Report a delivery problem</Text>
          </Pressable>
        ) : null}
        </ScrollView>
      </View>
    </EdgeToEdgeSafeArea>
  );
}

function ControlAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.controlAction,
        pressed && styles.controlActionPressed,
      ]}
    >
      <Ionicons color={palette.black} name={icon} size={23} />
      <Text style={styles.controlActionText}>{label}</Text>
    </Pressable>
  );
}

function ItineraryStop({
  index,
  label,
  meta,
  status,
  town,
}: {
  index: number;
  label: string;
  meta: string;
  status?: DeliveryWaypointProgress["status"];
  town: string;
}) {
  return (
    <View style={styles.itineraryStop}>
      <View style={styles.itineraryIndex}>
        <Text style={styles.itineraryIndexText}>
          {String(index).padStart(2, "0")}
        </Text>
      </View>
      <View style={styles.itineraryStopCopy}>
        <Text style={styles.itineraryStopLabel}>{label}</Text>
        <Text style={styles.itineraryStopTown}>{town}</Text>
        <Text numberOfLines={1} style={styles.itineraryStopMeta}>{meta}</Text>
      </View>
      <View style={[
        styles.itineraryStatus,
        status === "arrived" && styles.itineraryStatusArrived,
        status === "completed" && styles.itineraryStatusCompleted,
      ]}>
        <Ionicons
          color={palette.white}
          name={status === "completed" ? "checkmark" : status === "arrived" ? "location" : "arrow-forward"}
          size={16}
        />
      </View>
    </View>
  );
}

function waitingStepFor(workspace: DeliveryWorkspace) {
  if (workspace.my_role === "carrier" && workspace.delivery_state === "accepted") {
    return {
      help: "The customer is confirming the item is prepared. Pickup verification unlocks as soon as they mark it ready.",
      title: "Waiting for pickup readiness",
    };
  }
  if (
    workspace.my_role === "customer" &&
    workspace.delivery_state === "ready_for_pickup"
  ) {
    return {
      help: "Give the carrier the private pickup QR or six-digit code when the item changes hands.",
      title: "Carrier is collecting your item",
    };
  }
  if (
    workspace.my_role === "customer" &&
    ["collected", "in_transit", "arriving"].includes(workspace.delivery_state)
  ) {
    return {
      help: "Follow the live route here. ONYA will prompt you to confirm once the carrier completes the handoff.",
      title: "Carrier is completing the run",
    };
  }
  if (
    workspace.my_role === "carrier" &&
    workspace.delivery_state === "delivered_pending_confirmation"
  ) {
    return {
      help: "The customer has the delivery and is confirming the handoff before your protected earning is released.",
      title: "Waiting for customer confirmation",
    };
  }
  return null;
}

function nextAction(workspace: DeliveryWorkspace): {
  action: DeliveryAction;
  title: string;
  help: string;
  label: string;
  requiresPin?: boolean;
  pinLabel?: string;
} | null {
  if (workspace.my_role === "customer") {
    if (workspace.delivery_state === "accepted") {
      return {
        action: "mark_ready",
        title: "Ready for collection?",
        help: "Confirm the supplier has the item prepared before the carrier arrives.",
        label: "Mark ready for pickup",
      };
    }
    if (workspace.delivery_state === "delivered_pending_confirmation") {
      return {
        action: "confirm_delivery",
        title: "Confirm the handoff",
        help: "Confirm the item arrived as expected. This releases the carrier earning.",
        label: "Confirm delivery",
      };
    }
    return null;
  }

  if (workspace.delivery_state === "ready_for_pickup") {
    return {
      action: "verify_pickup",
      title: "Verify collection",
      help: "Ask the pickup contact for their single-use collection code.",
      label: "Verify and collect",
      pinLabel: "Pickup verification code",
      requiresPin: true,
    };
  }
  if (workspace.delivery_state === "collected") {
    return {
      action: "start_transit",
      title: "Start the run",
      help: "Location sharing becomes available after you start transit.",
      label: "Start transit",
    };
  }
  if (workspace.delivery_state === "in_transit") {
    return {
      action: "mark_arriving",
      title: "Nearing the destination?",
      help: "Let the customer know when you are on the final approach.",
      label: "Mark as arriving",
    };
  }
  if (workspace.delivery_state === "arriving") {
    return {
      action: "verify_delivery",
      title: "Verify delivery",
      help: "Ask the receiver for their single-use delivery code.",
      label: "Verify handoff",
      pinLabel: "Delivery verification code",
      requiresPin: true,
    };
  }
  return null;
}

function evidenceStageForState(
  state: DeliveryState,
): "pickup" | "delivery" {
  return ["arriving", "delivered_pending_confirmation", "completed"].includes(
    state,
  )
    ? "delivery"
    : "pickup";
}

function DeliveryProgress({ state }: { state: DeliveryState }) {
  const milestones = [
    { label: "Paid", minimumStep: 0 },
    { label: "Pickup", minimumStep: 1 },
    { label: "On route", minimumStep: 3 },
    { label: "Delivered", minimumStep: 5 },
  ];
  const currentStep = Math.max(0, activeSteps.indexOf(state));
  const currentMilestone = currentStep >= 5 ? 3 : currentStep >= 2 ? 2 : currentStep >= 1 ? 1 : 0;
  return (
    <View style={styles.progress}>
      {milestones.map((milestone, index) => {
        const complete = currentStep >= milestone.minimumStep;
        const active = currentMilestone === index;
        return (
          <View key={milestone.label} style={styles.progressStep}>
            <View style={styles.progressTrackRow}>
              <View
                style={[
                  styles.progressNode,
                  complete && styles.progressNodeComplete,
                  active && styles.progressNodeActive,
                ]}
              >
                {complete && !active ? (
                  <Ionicons color={palette.black} name="checkmark" size={10} />
                ) : null}
              </View>
              {index < milestones.length - 1 ? (
                <View
                  style={[
                    styles.progressLine,
                    currentMilestone > index && styles.progressLineActive,
                  ]}
                />
              ) : null}
            </View>
            <Text
              style={[
                styles.progressLabel,
                complete && styles.progressLabelComplete,
              ]}
            >
              {milestone.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

function formatDuration(durationSeconds: number) {
  const totalMinutes = Math.max(1, Math.round(durationSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} MIN`;
  return minutes === 0 ? `${hours} HR` : `${hours} HR ${minutes} MIN`;
}

function formatClock(value: string | null) {
  if (!value) return "NOT SET";
  return new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatLiveDistance(distanceMeters: number | null) {
  if (distanceMeters == null) return "WAITING";
  if (distanceMeters < 1000) return `${distanceMeters} M`;
  return `${(distanceMeters / 1000).toFixed(1)} KM`;
}

function formatDelay(delayMinutes: number) {
  if (delayMinutes < 60) return `${delayMinutes} MIN`;
  const hours = Math.floor(delayMinutes / 60);
  const minutes = delayMinutes % 60;
  return minutes === 0 ? `${hours} HR` : `${hours} HR ${minutes} MIN`;
}

function DataCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.dataCell}>
      <Text style={styles.dataLabel}>{label}</Text>
      <Text style={styles.dataValue}>{value}</Text>
    </View>
  );
}

function AddressBlock({
  address,
  contact,
  label,
  town,
}: {
  address: string;
  contact: string;
  label: string;
  town: string;
}) {
  return (
    <View style={styles.addressBlock}>
      <Text style={styles.addressLabel}>{label}</Text>
      <Text style={styles.addressTown}>{town}</Text>
      <Text style={styles.addressLine}>{address}</Text>
      <Text style={styles.addressContact}>{contact}</Text>
    </View>
  );
}

function SectionTitle({ index, title }: { index: string; title: string }) {
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionIndex}>{index}</Text>
      <Text style={styles.sectionTitleText}>{title}</Text>
    </View>
  );
}

function money(cents: number) {
  return new Intl.NumberFormat("en-AU", {
    currency: "AUD",
    currencyDisplay: "narrowSymbol",
    style: "currency",
  }).format(cents / 100);
}

function relativeTime(value: string) { return locationAge(value); }

function sentenceCase(value: string) {
  const normalized = value.replaceAll("_", " ").toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

function nextMilestone(state: DeliveryState) {
  if (["accepted", "ready_for_pickup"].includes(state)) return "Pickup pending";
  if (state === "collected") return "Ready to depart";
  if (state === "in_transit") return "En route";
  if (state === "arriving") return "Arriving now";
  if (state === "delivered_pending_confirmation") return "Handoff pending";
  if (state === "completed") return "Delivered";
  return stateLabels[state];
}

function formatDropoff(value: DeliveryPreferences["dropoff_location"]) {
  if (!value) return "SAFE LOCATION";
  return value.replaceAll("_", " ").toUpperCase();
}

function errorMessage(caught: unknown, fallback: string) {
  if (caught instanceof Error) return caught.message;
  if (
    caught &&
    typeof caught === "object" &&
    "message" in caught &&
    typeof caught.message === "string"
  ) {
    return caught.message;
  }
  return fallback;
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  shell: { flex: 1 },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 560,
    paddingBottom: 72,
    paddingHorizontal: 16,
    width: "100%",
  },
  loading: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  topBar: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 60,
    paddingHorizontal: 2,
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 44 },
  backText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: typeSize.meta,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.title,
    letterSpacing: -0.5,
  },
  hero: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginTop: 4,
    padding: 20,
    ...shadow.card,
  },
  kicker: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  status: {
    alignSelf: "flex-start",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.pill,
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    lineHeight: 38,
    marginTop: 16,
  },
  route: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: typeSize.body,
    lineHeight: 24,
    marginTop: 6,
  },
  liveMap: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.large,
    height: 258,
    marginTop: 12,
    overflow: "hidden",
    position: "relative",
  },
  liveMapBadge: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.pill,
    bottom: 12,
    flexDirection: "row",
    gap: 7,
    left: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    position: "absolute",
  },
  liveMapDot: {
    backgroundColor: palette.success,
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  liveMapBadgeText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 12,
  },
  routeMetricBadge: {
    backgroundColor: palette.white,
    borderRadius: radius.pill,
    bottom: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    position: "absolute",
    right: 12,
  },
  routeMetricText: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 12,
  },
  controlSheet: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginTop: 12,
    overflow: "hidden",
    ...shadow.card,
  },
  nextStepCard: {
    alignItems: "center",
    backgroundColor: palette.ink,
    borderRadius: radius.large,
    flexDirection: "row",
    gap: 14,
    marginTop: 12,
    padding: 16,
  },
  nextStepCopy: { flex: 1 },
  nextStepEyebrow: {
    color: "#ADBDF5",
    fontFamily: type.label,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  nextStepTitle: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 17,
    marginTop: 3,
  },
  nextStepHelp: {
    color: "#D7D9D6",
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  nextStepAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 15,
  },
  nextStepActionText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 12,
  },
  nextStepWaiting: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 6,
    minHeight: 42,
    paddingHorizontal: 13,
  },
  nextStepWaitingText: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 12,
  },
  etaRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 18,
  },
  etaCopy: { flex: 1, paddingRight: 16 },
  etaLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  etaValue: {
    color: palette.black,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    letterSpacing: -0.6,
    marginTop: 2,
  },
  etaMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
  stateStamp: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 70,
    justifyContent: "center",
    width: 70,
  },
  stateStampIndex: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 28,
    lineHeight: 31,
  },
  stateStampMeta: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  controlActions: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    paddingTop: 0,
  },
  controlAction: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.medium,
    flex: 1,
    gap: 5,
    justifyContent: "center",
    minHeight: 68,
  },
  controlActionPressed: { backgroundColor: palette.brandSoft },
  controlActionText: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 12,
  },
  progress: {
    backgroundColor: palette.white,
    flexDirection: "row",
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  progressStep: { flex: 1 },
  progressTrackRow: { alignItems: "center", flexDirection: "row" },
  progressNode: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: 9,
    borderWidth: 1,
    height: 16,
    justifyContent: "center",
    width: 16,
  },
  progressNodeComplete: {
    backgroundColor: palette.brandSoft,
    borderColor: palette.brand,
  },
  progressNodeActive: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
    borderWidth: 2,
  },
  progressLine: { backgroundColor: palette.outline, flex: 1, height: 2 },
  progressLineActive: { backgroundColor: palette.brand },
  progressLabel: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 7,
  },
  progressLabelComplete: { color: palette.ink, fontFamily: type.label },
  participantGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 12 },
  dataCell: {
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    minHeight: 94,
    padding: 16,
    width: "48.5%",
  },
  dataLabel: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  dataValue: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 16,
    lineHeight: 22,
    marginTop: 4,
  },
  sectionTitle: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    flexDirection: "row",
    marginTop: 16,
    minHeight: 60,
    paddingHorizontal: 14,
  },
  sectionIndex: {
    backgroundColor: palette.brandSoft,
    borderRadius: 18,
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 14,
    height: 36,
    lineHeight: 36,
    textAlign: "center",
    width: 36,
  },
  sectionTitleText: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: typeSize.subheading,
    paddingHorizontal: 12,
  },
  addressGrid: { flexDirection: "row", gap: 10, marginTop: 10 },
  itineraryPanel: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginTop: 10,
    padding: 16,
  },
  itineraryHeader: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingBottom: 13,
  },
  itineraryKicker: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  itineraryTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: typeSize.subheading,
    marginTop: 2,
  },
  itineraryStop: {
    alignItems: "center",
    borderBottomColor: palette.outline,
    borderBottomWidth: 1,
    flexDirection: "row",
    minHeight: 82,
    paddingVertical: 11,
  },
  itineraryIndex: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 21,
    height: 42,
    justifyContent: "center",
    width: 42,
  },
  itineraryIndexText: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 16,
  },
  itineraryStopCopy: { flex: 1, marginHorizontal: 12 },
  itineraryStopLabel: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  itineraryStopTown: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 16,
    marginTop: 2,
  },
  itineraryStopMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginTop: 2,
  },
  itineraryStatus: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 16,
    height: 32,
    justifyContent: "center",
    width: 32,
  },
  itineraryStatusArrived: { backgroundColor: palette.coral },
  itineraryStatusCompleted: { backgroundColor: "#168255" },
  waypointSuccess: {
    alignItems: "center",
    backgroundColor: "#168255",
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    flexDirection: "row",
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  waypointSuccessText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.7,
    marginLeft: 10,
  },
  waypointActionPanel: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    marginTop: 10,
    padding: 18,
  },
  waypointProximity: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: radius.medium,
    flexDirection: "row",
    marginBottom: 15,
    padding: 12,
  },
  waypointProximityAtStop: { backgroundColor: "#168255" },
  waypointProximityCopy: { flex: 1, marginLeft: 10 },
  waypointProximityTitle: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  waypointProximityMeta: {
    color: "#E3E7FF",
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 2,
  },
  waypointActionKicker: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  waypointActionTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
    marginTop: 3,
  },
  waypointActionAddress: {
    color: palette.black,
    fontFamily: type.body,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 4,
  },
  waypointIntelligenceRow: {
    gap: 8,
    flexDirection: "row",
    marginTop: 15,
  },
  waypointIntelligenceCell: {
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    flex: 1,
    minHeight: 64,
    padding: 9,
  },
  waypointIntelligenceLabel: {
    color: palette.muted,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  waypointIntelligenceValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    marginTop: 4,
  },
  waypointLateAlert: {
    alignItems: "center",
    backgroundColor: palette.coral,
    flexDirection: "row",
    marginTop: 10,
    padding: 11,
  },
  waypointLateAlertText: {
    color: palette.white,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 0.5,
    lineHeight: 15,
    marginLeft: 8,
  },
  operationsRecovery: {
    alignItems: "center",
    backgroundColor: "#FFE3A8",
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.medium,
    flexDirection: "row",
    marginTop: 10,
    padding: 12,
  },
  operationsRecoveryAcknowledged: { backgroundColor: "#CDEFD9" },
  operationsRecoveryCopy: { flex: 1, marginLeft: 10 },
  operationsRecoveryTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  operationsRecoveryDetail: {
    color: palette.black,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
  },
  waypointActionInstructions: {
    borderLeftColor: palette.coral,
    borderLeftWidth: 4,
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 13,
    paddingLeft: 10,
  },
  waypointActionButton: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: radius.pill,
    flexDirection: "row",
    justifyContent: "center",
    marginTop: 16,
    minHeight: 58,
  },
  waypointActionButtonComplete: { backgroundColor: palette.coral },
  waypointActionButtonText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    marginLeft: 9,
  },
  waypointAllComplete: {
    alignItems: "center",
    backgroundColor: "#168255",
    borderBottomColor: palette.outline,
    borderBottomWidth: 2,
    flexDirection: "row",
    padding: 18,
  },
  waypointAllCompleteTitle: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    marginLeft: 12,
  },
  waypointAllCompleteMeta: {
    color: "#CFF4E3",
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
    marginLeft: 12,
    marginTop: 2,
  },
  addressBlock: {
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    minHeight: 166,
    padding: 16,
    width: "48.5%",
  },
  addressLabel: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 12,
  },
  addressTown: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 20,
    marginTop: 7,
  },
  addressLine: {
    color: palette.black,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  addressContact: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  preferencePanel: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    marginTop: 10,
    padding: 16,
  },
  preferenceHeading: { alignItems: "center", flexDirection: "row" },
  preferenceIcon: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 23,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  preferenceCopy: { flex: 1, marginLeft: 12 },
  preferenceTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  preferenceMeta: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 2,
  },
  preferenceInstructions: {
    backgroundColor: palette.white,
    borderLeftColor: palette.coral,
    borderLeftWidth: 5,
    color: palette.black,
    borderRadius: radius.medium,
    fontFamily: type.body,
    fontSize: 16,
    lineHeight: 24,
    marginTop: 12,
    padding: 12,
  },
  evidenceIntro: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.large,
    flexDirection: "row",
    marginTop: 10,
    padding: 16,
  },
  evidenceIntroIcon: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 24,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  evidenceIntroCopy: { flex: 1, marginLeft: 12 },
  evidenceIntroTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 18,
  },
  evidenceIntroMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 2,
  },
  evidenceCount: {
    color: palette.brand,
    fontFamily: type.strong,
    fontSize: 24,
    marginLeft: 12,
  },
  evidenceSuccess: {
    alignItems: "center",
    backgroundColor: palette.successSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 9,
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  evidenceSuccessText: {
    color: palette.ink,
    flex: 1,
    fontFamily: type.strong,
    fontSize: 14,
  },
  evidenceError: {
    alignItems: "center",
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 9,
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  evidenceErrorText: {
    color: palette.danger,
    flex: 1,
    fontFamily: type.strong,
    fontSize: 14,
    lineHeight: 20,
  },
  evidenceCapture: {
    backgroundColor: palette.white,
    borderRadius: radius.large,
    marginTop: 10,
    padding: 16,
  },
  evidenceStageRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  evidenceStageLabel: {
    color: palette.cobalt,
    fontFamily: type.strong,
    fontSize: 16,
  },
  evidenceStageMeta: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  evidenceNoteInput: {
    backgroundColor: palette.canvas,
    borderColor: palette.outline,
    borderWidth: 1,
    color: palette.black,
    borderRadius: radius.medium,
    fontFamily: type.body,
    fontSize: 16,
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  evidenceActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 12,
  },
  evidencePhotoAction: {
    alignItems: "center",
    backgroundColor: palette.black,
    borderRadius: radius.pill,
    flexBasis: 220,
    flexDirection: "row",
    flexGrow: 1,
    gap: 8,
    justifyContent: "center",
    minHeight: 48,
    minWidth: 0,
    paddingHorizontal: 16,
  },
  evidencePhotoText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  temperatureEntry: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.pill,
    flexBasis: 220,
    flexDirection: "row",
    flexGrow: 1,
    minHeight: 48,
    minWidth: 0,
    overflow: "hidden",
  },
  temperatureInput: {
    color: palette.black,
    flex: 1,
    flexBasis: 0,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    minWidth: 0,
    paddingHorizontal: 12,
    textAlign: "right",
  },
  temperatureUnit: {
    color: palette.muted,
    flexShrink: 0,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    marginRight: 8,
  },
  temperatureSave: {
    alignItems: "center",
    alignSelf: "stretch",
    backgroundColor: palette.coral,
    borderRadius: radius.pill,
    flexShrink: 0,
    justifyContent: "center",
    width: 48,
  },
  signatureCapture: {
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 14,
  },
  recipientNameInput: {
    backgroundColor: palette.canvas,
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.medium,
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  signatureAction: {
    alignItems: "center",
    backgroundColor: palette.coral,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 9,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  signatureActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  signaturePad: {
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.medium,
    height: 310,
    marginTop: 10,
    overflow: "hidden",
  },
  evidenceList: { backgroundColor: palette.canvas, gap: 10, marginTop: 10 },
  emptyEvidence: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    lineHeight: 20,
    padding: 18,
    textAlign: "center",
  },
  evidenceCard: {
    backgroundColor: palette.white,
    borderRadius: radius.medium,
    minHeight: 94,
    padding: 12,
  },
  evidenceCardMain: {
    flexDirection: "row",
  },
  evidenceImage: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.small,
    height: 78,
    width: 92,
  },
  signatureEvidenceImage: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
  },
  temperatureReading: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.small,
    height: 78,
    justifyContent: "center",
    width: 92,
  },
  temperatureValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    marginTop: 2,
  },
  evidenceCardCopy: { flex: 1, justifyContent: "center", marginLeft: 12 },
  evidenceCardHeading: {
    alignItems: "flex-start",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  evidenceHeadingCopy: { flex: 1, paddingRight: 8 },
  evidenceType: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  evidenceTime: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 2,
  },
  evidenceBy: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 3,
  },
  evidenceNote: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  evidenceManageActions: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  evidenceEditAction: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: radius.pill,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  evidenceRemoveAction: {
    alignItems: "center",
    backgroundColor: palette.dangerSoft,
    borderRadius: radius.pill,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  evidenceEditor: {
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
  },
  evidenceTemperatureEditor: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: palette.canvas,
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    minHeight: 46,
    paddingHorizontal: 12,
  },
  evidenceEditTemperatureInput: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 18,
    minWidth: 72,
    textAlign: "right",
  },
  evidenceEditTemperatureUnit: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 14,
    marginLeft: 5,
  },
  evidenceEditNoteInput: {
    backgroundColor: palette.canvas,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    color: palette.ink,
    fontFamily: type.body,
    fontSize: 15,
    minHeight: 82,
    padding: 12,
    textAlignVertical: "top",
  },
  evidenceEditorActions: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "flex-end",
  },
  evidenceCancelAction: {
    alignItems: "center",
    borderRadius: radius.pill,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 16,
  },
  evidenceCancelActionText: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 13,
  },
  evidenceSaveAction: {
    alignItems: "center",
    backgroundColor: palette.ink,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 7,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 16,
  },
  evidenceSaveActionText: {
    color: palette.white,
    fontFamily: type.label,
    fontSize: 13,
  },
  codePanel: {
    backgroundColor: palette.brandSoft,
    borderLeftColor: palette.brand,
    borderLeftWidth: 7,
    borderRadius: radius.large,
    margin: 16,
    padding: 16,
  },
  codeContent: {
    alignItems: "center",
    flexDirection: "row",
    gap: 16,
    justifyContent: "space-between",
    marginTop: 10,
  },
  codeCopy: { flex: 1 },
  codeEyebrow: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 1,
  },
  codeValue: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 48,
    letterSpacing: 8,
    marginTop: 5,
  },
  codeStage: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    letterSpacing: 1.4,
    marginTop: 2,
  },
  qrFrame: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    padding: 8,
  },
  codeHelp: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  actionPanel: { backgroundColor: palette.white, padding: 18 },
  actionTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 25,
  },
  actionHelp: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  pinInput: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.medium,
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    letterSpacing: 8,
    marginTop: 14,
    minHeight: 54,
    paddingHorizontal: 14,
  },
  handoffError: {
    alignItems: "flex-start",
    backgroundColor: "#FDE8E6",
    borderColor: palette.danger,
    borderWidth: 1,
    borderRadius: radius.medium,
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
    padding: 12,
  },
  handoffFeedbackCopy: { flex: 1 },
  handoffErrorTitle: {
    color: palette.danger,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.8,
  },
  handoffErrorText: {
    color: palette.danger,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  scanAction: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  scanActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    letterSpacing: 0.8,
  },
  photoRequirement: {
    backgroundColor: palette.black,
    borderRadius: radius.large,
    marginTop: 12,
    padding: 14,
  },
  photoRequirementCopy: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
  },
  photoRequirementText: { flex: 1 },
  photoRequirementTitle: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    letterSpacing: 0.8,
  },
  photoRequirementHelp: {
    color: "#B8BCC8",
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  photoRequirementAction: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 12,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  photoRequirementActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.7,
  },
  photoLibraryAction: {
    alignItems: "center",
    borderColor: "#4E5568",
    borderWidth: 1,
    justifyContent: "center",
    marginTop: 8,
    minHeight: 42,
    paddingHorizontal: 12,
  },
  photoLibraryActionText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.7,
  },
  photoRequirementError: {
    color: palette.coral,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 10,
  },
  scannerPanel: {
    backgroundColor: palette.black,
    height: 330,
    marginTop: 10,
    overflow: "hidden",
    position: "relative",
  },
  scannerCamera: StyleSheet.absoluteFill,
  scannerGuide: {
    borderColor: palette.coral,
    borderWidth: 1,
    height: 190,
    left: "50%",
    marginLeft: -95,
    marginTop: -110,
    position: "absolute",
    top: "50%",
    width: 190,
  },
  scannerClose: {
    alignItems: "center",
    backgroundColor: palette.black,
    bottom: 12,
    left: 12,
    minHeight: 42,
    paddingHorizontal: 16,
    position: "absolute",
    right: 12,
  },
  scannerCloseText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    letterSpacing: 0.8,
    lineHeight: 42,
  },
  primaryAction: {
    alignItems: "center",
    backgroundColor: palette.coral,
    borderRadius: radius.pill,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  primaryActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  actionMuted: { opacity: 0.45 },
  handoffSuccess: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderColor: palette.cobalt,
    borderWidth: 1,
    borderRadius: radius.large,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 16,
  },
  handoffSuccessIcon: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.cobalt,
    borderRadius: 24,
    borderWidth: 1,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  handoffSuccessTitle: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    letterSpacing: 0.6,
  },
  handoffSuccessText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  receiptAction: {
    alignItems: "center",
    backgroundColor: palette.black,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginHorizontal: 16,
    marginTop: 16,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  receiptActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.6,
  },
  reviewAction: {
    alignItems: "center",
    backgroundColor: palette.coral,
    borderRadius: radius.pill,
    flexDirection: "row",
    justifyContent: "space-between",
    margin: 16,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  reviewActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  locationPanel: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: radius.large,
    flexDirection: "row",
    gap: 14,
    padding: 16,
  },
  locationIcon: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 25,
    height: 50,
    justifyContent: "center",
    width: 50,
  },
  locationCopy: { flex: 1 },
  locationTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 18,
  },
  locationMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 3,
  },
  locationAction: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.brand,
    borderWidth: 1,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    minHeight: 48,
    paddingHorizontal: 14,
  },
  locationActionText: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  adapterNote: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 9,
  },
  messageList: { backgroundColor: palette.white, borderRadius: radius.large, marginTop: 10, padding: 14 },
  emptyMessage: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    paddingVertical: 16,
    textAlign: "center",
  },
  messageBubble: { borderRadius: radius.medium, marginBottom: 10, maxWidth: "88%", padding: 12 },
  ownMessage: { alignSelf: "flex-end", backgroundColor: palette.brandSoft },
  otherMessage: { alignSelf: "flex-start", backgroundColor: palette.surfaceMuted },
  systemMessage: {
    alignSelf: "stretch",
    backgroundColor: palette.black,
    maxWidth: "100%",
  },
  messageAuthor: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  messageBody: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: 3,
  },
  systemMessageText: { color: palette.white },
  systemMessageMeta: { color: palette.subtle },
  messageTime: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    marginTop: 5,
  },
  composer: {
    alignItems: "stretch",
    backgroundColor: palette.white,
    flexDirection: "row",
    gap: 8,
    padding: 14,
    paddingTop: 0,
  },
  messageInput: {
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: radius.medium,
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_400Regular",
    minHeight: 48,
    padding: 12,
  },
  sendAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 25,
    justifyContent: "center",
    width: 50,
  },
  error: {
    color: palette.danger,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    lineHeight: 18,
    margin: 16,
  },
  disputeAction: {
    alignItems: "center",
    borderColor: palette.danger,
    borderWidth: 1,
    borderRadius: radius.pill,
    margin: 16,
    minHeight: 48,
    justifyContent: "center",
  },
  disputeText: {
    color: palette.danger,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  emptyTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 26,
  },
  secondaryAction: {
    borderColor: palette.brand,
    borderWidth: 1,
    borderRadius: radius.pill,
    marginTop: 20,
    minHeight: 48,
    paddingHorizontal: 18,
    justifyContent: "center",
  },
  secondaryActionText: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
});
