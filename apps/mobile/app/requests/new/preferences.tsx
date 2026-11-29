import { Ionicons } from "@expo/vector-icons";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../../../components/TransparentPage";
import { Disclosure } from "../../../components/Disclosure";
import {
  publishRequest,
  resolveDeliveryRoute,
  saveDeliveryPreferences,
  saveDeliveryWaypoints,
} from "../../../lib/requests";
import type {
  ContactPreference,
  DeliveryWaypointInput,
  DropoffLocation,
  HandoffMethod,
} from "../../../lib/requests";
import { palette, radius, shadow, space, type, typeSize } from "../../../lib/theme";

const locationOptions: Array<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: DropoffLocation;
}> = [
  { icon: "home-outline", label: "Doorstep", value: "doorstep" },
  { icon: "business-outline", label: "Reception", value: "reception" },
  { icon: "cube-outline", label: "Loading dock", value: "loading_dock" },
  { icon: "trail-sign-outline", label: "Farm gate", value: "farm_gate" },
  { icon: "shield-checkmark-outline", label: "Security", value: "security" },
  { icon: "ellipsis-horizontal", label: "Other", value: "other" },
];

const contactOptions: Array<{ label: string; value: ContactPreference }> = [
  { label: "Message", value: "message" },
  { label: "Call", value: "call" },
  { label: "Either", value: "either" },
];

export default function RequestPreferencesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    bounty?: string;
    flow?: string;
    itemName?: string;
    itemWeight?: string;
    itemHandling?: string;
    destinationAddressLine: string;
    destinationContactName: string;
    destinationContactPhone: string;
    destinationPostcode: string;
    destinationTown: string;
    pickupAddressLine: string;
    pickupContactName: string;
    pickupContactPhone: string;
    pickupPostcode: string;
    pickupTown: string;
    requestId: string;
    scheduledPickupAt?: string;
    source?: string;
    waypoints?: string;
  }>();
  const [handoffMethod, setHandoffMethod] =
    useState<HandoffMethod>("hand_to_me");
  const [dropoffLocation, setDropoffLocation] =
    useState<DropoffLocation>("doorstep");
  const [instructions, setInstructions] = useState("");
  const [contactPreference, setContactPreference] =
    useState<ContactPreference>("message");
  const [photoRequired, setPhotoRequired] = useState(true);
  const [bounty, setBounty] = useState(params.bounty ?? "");
  const [declared, setDeclared] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const summary = `${params.pickupTown ?? "Pickup"} → ${params.destinationTown ?? "Drop-off"}`;

  async function publish() {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await saveDeliveryPreferences({
        contactPreference,
        deliveryInstructions: instructions,
        dropoffLocation:
          handoffMethod === "leave_safely" ? dropoffLocation : null,
        handoffMethod,
        photoRequired,
        requestId: params.requestId,
      });
      await saveDeliveryWaypoints(
        params.requestId,
        parseWaypoints(params.waypoints),
      );
      await publishRequest({
        bountyCents: Math.round(Number(bounty) * 100),
        declarationAccepted: declared,
        destinationAddressLine: params.destinationAddressLine,
        destinationContactName: params.destinationContactName,
        destinationContactPhone: params.destinationContactPhone,
        destinationPostcode: params.destinationPostcode,
        destinationTown: params.destinationTown,
        pickupAddressLine: params.pickupAddressLine,
        pickupAt: params.scheduledPickupAt,
        pickupContactName: params.pickupContactName,
        pickupContactPhone: params.pickupContactPhone,
        pickupPostcode: params.pickupPostcode,
        pickupTown: params.pickupTown,
        requestId: params.requestId,
      });
      let routeResolution: "ready" | "unavailable" = "ready";
      try {
        await resolveDeliveryRoute(params.requestId);
      } catch {
        // Publishing is the primary action. A provider outage must not lose the
        // job; the published screen shows the secure fallback state instead.
        routeResolution = "unavailable";
      }
      router.replace({
        pathname: "/requests/[id]/published",
        params: { id: params.requestId, routeResolution },
      });
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not publish request",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const valid =
    Number.isFinite(Number(bounty)) &&
    Number(bounty) >= 20 &&
    declared &&
    (handoffMethod === "hand_to_me" || Boolean(dropoffLocation)) &&
    instructions.trim().length <= 500;

  if (!params.requestId) return <Redirect href="/requests/new" />;

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.back()}
            style={styles.backAction}
          >
            <Ionicons color={palette.ink} name="arrow-back-outline" size={22} />
            <Text style={styles.back}>Back</Text>
          </Pressable>
          <Text style={styles.brand}>ONYA</Text>
        </View>

        <View style={styles.hero}>
          <Text style={styles.kicker}>Send something</Text>
          <Text style={styles.title}>Review your delivery.</Text>
          <Text style={styles.route}>{summary}</Text>
          <View style={styles.progress}>
            <View style={[styles.progressActive, { width: "100%" }]} />
          </View>
          <Text style={styles.step}>Step 4 of 4 · Review & post</Text>
        </View>

        <View style={styles.content}>
          <View style={styles.reviewPanel}>
            {params.itemName ? <>
              <Text style={styles.fieldLabel}>Item</Text>
              <Text style={styles.route}>{params.itemName}</Text>
              <Text style={styles.declarationText}>{params.itemWeight} kg · {params.itemHandling}</Text>
            </> : null}
            <Text style={styles.fieldLabel}>Pickup</Text>
            <Text style={styles.route}>{params.pickupAddressLine}, {params.pickupTown}</Text>
            <Text style={styles.declarationText}>{params.pickupContactName} · {params.pickupContactPhone}</Text>
            <Text style={styles.fieldLabel}>Drop-off</Text>
            <Text style={styles.route}>{params.destinationAddressLine}, {params.destinationTown}</Text>
            <Text style={styles.declarationText}>{params.destinationContactName} · {params.destinationContactPhone}</Text>
            {parseWaypoints(params.waypoints).length > 0 ? (
              <Text style={styles.declarationText}>{parseWaypoints(params.waypoints).length} extra stop(s) included</Text>
            ) : null}
            <Text style={styles.fieldLabel}>Pickup timing</Text>
            <Text style={styles.declarationText}>
              {params.scheduledPickupAt
                ? new Date(params.scheduledPickupAt).toLocaleString("en-AU")
                : "From one hour after posting. Confirm the time with your courier."}
            </Text>
          </View>
          <Text style={styles.fieldLabel}>Your delivery budget (AUD)</Text>
          <TextInput
            accessibilityLabel="Delivery budget in Australian dollars"
            inputMode="decimal"
            onChangeText={setBounty}
            placeholder="Minimum $20"
            placeholderTextColor={palette.subtle}
            style={styles.bountyInput}
            value={bounty}
          />
          <Text style={styles.declarationText}>
            Couriers can send offers. You choose a courier and confirm the price before booking.
          </Text>
          <Disclosure
            title="Handoff & delivery notes"
            summary={`${handoffMethod === "hand_to_me" ? "Hand to receiver" : "Leave safely"} · ${photoRequired ? "Photo required" : "Photo optional"}`}
          >
          <Text style={styles.sectionTitle}>How should it arrive?</Text>
          <View style={styles.methodGrid}>
            <ChoiceCard
              icon="hand-left-outline"
              label="Hand to receiver"
              onPress={() => setHandoffMethod("hand_to_me")}
              selected={handoffMethod === "hand_to_me"}
            />
            <ChoiceCard
              icon="lock-closed-outline"
              label="Leave safely"
              onPress={() => setHandoffMethod("leave_safely")}
              selected={handoffMethod === "leave_safely"}
            />
          </View>

          {handoffMethod === "leave_safely" ? (
            <>
              <Text style={styles.fieldLabel}>Safe drop location</Text>
              <View style={styles.locationGrid}>
                {locationOptions.map((option) => {
                  const selected = dropoffLocation === option.value;
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={option.value}
                      onPress={() => setDropoffLocation(option.value)}
                      style={[
                        styles.locationOption,
                        selected && styles.locationOptionSelected,
                      ]}
                    >
                      <Ionicons
                        color={selected ? palette.white : palette.black}
                        name={option.icon}
                        size={22}
                      />
                      <Text
                        style={[
                          styles.locationText,
                          selected && styles.locationTextSelected,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          <Text style={styles.fieldLabel}>Access & delivery notes</Text>
          <TextInput
            accessibilityLabel="Access and delivery notes"
            maxLength={500}
            multiline
            onChangeText={setInstructions}
            placeholder="Landmark, entrance, gate or handling instructions"
            placeholderTextColor={palette.subtle}
            style={styles.notesInput}
            value={instructions}
          />
          <Text style={styles.characterCount}>{instructions.length}/500</Text>

          <Text style={styles.fieldLabel}>Best way to contact you</Text>
          <View style={styles.segmentedControl}>
            {contactOptions.map((option) => {
              const selected = contactPreference === option.value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  key={option.value}
                  onPress={() => setContactPreference(option.value)}
                  style={[
                    styles.segment,
                    selected && styles.segmentSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      selected && styles.segmentTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.toggleRow}>
            <View style={styles.toggleIcon}>
              <Ionicons color={palette.brand} name="camera-outline" size={23} />
            </View>
            <View style={styles.toggleCopy}>
              <Text style={styles.toggleTitle}>Require delivery photo</Text>
              <Text style={styles.toggleHelp}>
                The carrier must capture proof before completing the handoff.
              </Text>
            </View>
            <Switch
              accessibilityLabel="Require delivery photo"
              onValueChange={setPhotoRequired}
              trackColor={{ false: palette.outline, true: palette.cobalt }}
              thumbColor={palette.white}
              value={photoRequired}
            />
          </View>
          </Disclosure>
            <View style={styles.declarationRow}>
              <Switch
                accessibilityLabel="Declare package contents"
                onValueChange={setDeclared}
                trackColor={{ false: palette.outline, true: palette.cobalt }}
                thumbColor={palette.white}
                value={declared}
              />
              <Text style={styles.declarationText}>
                I declare the package contents are accurate and are not
                prohibited.
              </Text>
            </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={!valid || submitting}
            onPress={() => void publish()}
            style={({ pressed }) => [
              styles.primaryAction,
              (!valid || pressed || submitting) && styles.actionMuted,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <>
                <Text style={styles.primaryActionText}>
                  Post delivery
                </Text>
                <Ionicons
                  color={palette.white}
                  name="arrow-forward-outline"
                  size={25}
                />
              </>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </TransparentPage>
  );
}

function parseWaypoints(value?: string): DeliveryWaypointInput[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as DeliveryWaypointInput[];
    return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
  } catch {
    return [];
  }
}

function ChoiceCard({
  icon,
  label,
  onPress,
  selected,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  selected: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.methodCard, selected && styles.methodCardSelected]}
    >
      <View style={[styles.methodIcon, selected && styles.methodIconSelected]}>
        <Ionicons
          color={selected ? palette.white : palette.cobalt}
          name={icon}
          size={28}
        />
      </View>
      <Text
        style={[styles.methodLabel, selected && styles.methodLabelSelected]}
      >
        {label}
      </Text>
      <Ionicons
        color={selected ? palette.white : palette.outline}
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        size={24}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 520,
    paddingBottom: 56,
    width: "100%",
  },
  topRow: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 56,
    paddingHorizontal: 20,
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 8 },
  back: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 14,
  },
  brand: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: 24,
    letterSpacing: -1.4,
  },
  hero: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginHorizontal: space.lg,
    paddingBottom: 24,
    paddingHorizontal: 22,
    paddingTop: 24,
    ...shadow.card,
  },
  kicker: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 14,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    letterSpacing: -1.2,
    lineHeight: 36,
    marginTop: 14,
  },
  route: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 16,
    marginTop: 16,
  },
  progress: {
    backgroundColor: palette.outline,
    borderRadius: radius.pill,
    height: 5,
    marginTop: 24,
  },
  progressActive: {
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    height: 5,
    width: "75%",
  },
  step: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 12,
    marginTop: 10,
  },
  content: { paddingHorizontal: 20, paddingTop: 28 },
  sectionTitle: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 27,
    marginBottom: 14,
  },
  methodGrid: { flexDirection: "row", gap: 10, marginBottom: 28 },
  methodCard: {
    alignItems: "flex-start",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    flex: 1,
    gap: 12,
    minHeight: 156,
    padding: 15,
  },
  methodCardSelected: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
  },
  methodIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  methodIconSelected: { backgroundColor: palette.cobalt },
  methodLabel: {
    color: palette.black,
    flex: 1,
    fontFamily: type.strong,
    fontSize: 17,
  },
  methodLabelSelected: { color: palette.white },
  fieldLabel: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 13,
    marginBottom: 9,
    marginTop: 4,
  },
  locationGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 26,
  },
  locationOption: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    flexBasis: "31%",
    flexGrow: 1,
    gap: 7,
    minHeight: 86,
    justifyContent: "center",
    padding: 8,
  },
  locationOptionSelected: {
    backgroundColor: palette.cobalt,
    borderColor: palette.cobalt,
  },
  locationText: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 12,
    textAlign: "center",
  },
  locationTextSelected: { color: palette.white },
  notesInput: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 23,
    minHeight: 122,
    padding: 14,
    textAlignVertical: "top",
  },
  characterCount: {
    color: palette.muted,
    fontSize: 12,
    marginBottom: 24,
    marginTop: 6,
    textAlign: "right",
  },
  segmentedControl: {
    backgroundColor: palette.surfaceMuted,
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 26,
    overflow: "hidden",
  },
  segment: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    minHeight: 46,
  },
  segmentSelected: { backgroundColor: palette.ink, borderRadius: radius.pill },
  segmentText: {
    color: palette.black,
    fontFamily: type.label,
    fontSize: 12,
  },
  segmentTextSelected: { color: palette.white },
  toggleRow: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    flexDirection: "row",
    marginBottom: 26,
    padding: 14,
  },
  toggleIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: radius.medium,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  toggleCopy: { flex: 1, marginHorizontal: 12 },
  toggleTitle: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 15,
  },
  toggleHelp: {
    color: palette.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  reviewPanel: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    marginTop: 2,
    padding: 16,
  },
  reviewKicker: {
    color: palette.cobalt,
    fontFamily: type.label,
    fontSize: 12,
  },
  reviewTitle: {
    color: palette.black,
    fontFamily: type.strong,
    fontSize: 22,
    marginTop: 8,
  },
  reviewMeta: {
    color: palette.muted,
    fontFamily: type.body,
    fontSize: 12,
    marginBottom: 18,
    marginTop: 6,
  },
  bountyInput: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderRadius: radius.medium,
    borderWidth: 1,
    color: palette.black,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 24,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  declarationRow: {
    alignItems: "center",
    flexDirection: "row",
    marginTop: 18,
  },
  declarationText: {
    color: palette.black,
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    marginLeft: 12,
  },
  error: {
    color: palette.danger,
    fontSize: 14,
    marginTop: 16,
    textAlign: "center",
  },
  primaryAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: radius.pill,
    flexDirection: "row",
    gap: 12,
    justifyContent: "center",
    marginTop: 18,
    minHeight: 62,
  },
  primaryActionText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 19,
  },
  actionMuted: { opacity: 0.48 },
});
