import { Disclosure } from "../../components/Disclosure";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import type { ComponentProps } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../../components/TransparentPage";
import { PickupArtwork } from "../../components/HomeDiscovery";
import { saveItemDraft, uploadRequestPhotos } from "../../lib/requests";
import type { ItemCategory } from "../../lib/requests";
import { palette, radius, shadow, space, type } from "../../lib/theme";

const colours = {
  background: palette.white,
  primary: palette.cobalt,
  text: palette.black,
  muted: palette.muted,
  border: palette.outline,
  error: palette.danger,
} as const;

const categoryOptions: Array<{ label: string; value: ItemCategory }> = [
  { label: "General", value: "general" },
  { label: "Groceries", value: "groceries" },
  { label: "Meat", value: "meat" },
  { label: "Seafood", value: "seafood" },
  { label: "Other", value: "other" },
];

export default function NewRequestScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    flow?: string;
    destinationPostcode?: string;
    destinationTown?: string;
    pickupPostcode?: string;
    pickupTown?: string;
    requestId?: string;
    destinationAddressLine?: string;
    destinationContactName?: string;
    destinationContactPhone?: string;
    pickupAddressLine?: string;
    pickupContactName?: string;
    pickupContactPhone?: string;
    waypoints?: string;
  }>();
  const {
    destinationPostcode,
    destinationTown,
    pickupPostcode,
    pickupTown,
    requestId: initialRequestId,
  } = params;
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ItemCategory>("general");
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [quantityUnit, setQuantityUnit] = useState("item");
  const [weight, setWeight] = useState("");
  const [declaredValue, setDeclaredValue] = useState("");
  const [fragile, setFragile] = useState(false);
  const [temperatureControlled, setTemperatureControlled] = useState(false);
  const [minimumTemperature, setMinimumTemperature] = useState("0");
  const [maximumTemperature, setMaximumTemperature] = useState("5");
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [draftRequestId, setDraftRequestId] = useState<string | null>(
    initialRequestId ?? null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function continueToPickup() {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const requestId = await saveItemDraft({
        requestId: draftRequestId,
        name,
        description,
        category,
        quantity: Number(quantity),
        quantityUnit,
        weightKg: Number(weight),
        declaredValueCents: Math.round(Number(declaredValue) * 100),
        fragile,
        temperatureControlled,
        minimumTemperatureC: temperatureControlled
          ? Number(minimumTemperature)
          : null,
        maximumTemperatureC: temperatureControlled
          ? Number(maximumTemperature)
          : null,
      });

      // Keep the server-created draft before starting fallible photo uploads.
      // Retrying this screen now updates the same request instead of creating
      // another draft when an upload or navigation step fails.
      setDraftRequestId(requestId);
      router.setParams({ requestId });
      await uploadRequestPhotos(requestId, photos);

      router.push({
        pathname: params.flow === "send" ? "/requests/new/preferences" : "/requests/new/route",
        params: {
          ...params,
          destinationPostcode,
          destinationTown,
          pickupPostcode,
          pickupTown,
          requestId,
          itemName: name.trim(),
          itemWeight: weight,
          itemHandling: [fragile && "Fragile", temperatureControlled && `${minimumTemperature}–${maximumTemperature}°C`].filter(Boolean).join(" · ") || "Standard handling",
        },
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save draft");
    } finally {
      setSubmitting(false);
    }
  }

  async function choosePhotos() {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library access is required to add item evidence.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: true,
      base64: Platform.OS !== "web",
      mediaTypes: ["images"],
      quality: 0.76,
      selectionLimit: 5,
    });
    if (!result.canceled) {
      setPhotos(result.assets.slice(0, 5));
    }
  }

  const valid =
    name.trim().length >= 2 &&
    Number.isFinite(Number(quantity)) &&
    Number(quantity) > 0 &&
    Number.isFinite(Number(weight)) && Number(weight) > 0 &&
    declaredValue.trim().length > 0 && Number.isFinite(Number(declaredValue)) && Number(declaredValue) >= 0 &&
    (!temperatureControlled ||
      (minimumTemperature.trim().length > 0 && maximumTemperature.trim().length > 0 &&
        Number.isFinite(Number(minimumTemperature)) && Number.isFinite(Number(maximumTemperature)) &&
        Number(maximumTemperature) >= Number(minimumTemperature)));

  if (!params.flow && !initialRequestId) {
    return <Redirect href={{ pathname: "/requests/new/route", params: { ...params, flow: "send" } }} />;
  }

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backAction}>
          <Ionicons color={colours.primary} name="arrow-back-outline" size={20} />
          <Text style={styles.back}>Back</Text>
        </Pressable>
        <View style={styles.formHero}><View style={styles.heroCopy}><Text style={styles.kicker}>Send something</Text>
        <Text accessibilityRole="header" style={styles.title}>What needs collecting?</Text>
        <Text style={styles.step}>{params.flow === "send" ? "Step 3 of 4 · Item" : "Step 1 of 4"}</Text>
        </View><View style={styles.heroArt}><PickupArtwork kind="groceries" size={72} /></View></View>
        <View style={styles.steps}>
          {(params.flow === "send" ? ["Pickup", "Drop-off", "Item", "Review"] : ["Item", "Route", "Preferences", "Review"]).map((label, index) => {
            const current = params.flow === "send" ? 2 : 0;
            return <View key={label} style={styles.stepItem}><View style={[styles.stepLine, index <= current && styles.stepLineActive]} /><Text style={[styles.stepLabel, index === current && styles.stepLabelActive]}>{label}</Text></View>;
          })}
        </View>

        <Field label="Item name" placeholder="What are we picking up?" onChangeText={setName} value={name} />
        <Disclosure title="Item type" summary={categoryOptions.find(option => option.value === category)?.label ?? "General"}>
        <View style={styles.field}>
          <Text style={styles.fieldLabel}>Category</Text>
          <View style={styles.categoryGrid}>
            {categoryOptions.map((option) => {
              const selected = category === option.value;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  key={option.value}
                  onPress={() => setCategory(option.value)}
                  style={[
                    styles.categoryOption,
                    selected && styles.categoryOptionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      selected && styles.categoryTextSelected,
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        </Disclosure>
        <View style={styles.twoColumns}>
          <Field
            compact
            inputMode="decimal"
            label="Weight (kg)"
            onChangeText={setWeight}
            value={weight}
          />
          <Field
            compact
            inputMode="decimal"
            label="Declared value (AUD)"
            onChangeText={setDeclaredValue}
            value={declaredValue}
          />
        </View>

        <Text style={styles.photoHelp}>Approximate weight helps match a vehicle. Declared value is the item’s replacement value.</Text>
        <Disclosure title="Description and quantity" summary={`${quantity} ${quantityUnit} · ${description}`} defaultOpen={false}>
        <Field
          label="Short description"
          multiline
          onChangeText={setDescription}
          value={description}
        />
        <View style={styles.twoColumns}>
          <Field
            compact
            inputMode="decimal"
            label="Quantity"
            onChangeText={setQuantity}
            value={quantity}
          />
          <Field
            compact
            label="Unit"
            onChangeText={setQuantityUnit}
            value={quantityUnit}
          />
        </View>
        </Disclosure>
        <Pressable
          accessibilityRole="button"
          onPress={() => void choosePhotos()}
          style={styles.photoArea}
        >
          <Ionicons color={colours.primary} name="camera-outline" size={28} />
          <Text style={styles.photoTitle}>
            {photos.length === 0
              ? "Add photos"
              : `${photos.length} photo${photos.length === 1 ? "" : "s"} ready`}
          </Text>
          <Text style={styles.photoHelp}>
            {photos.length === 0
              ? "Add up to five photos to help your carrier prepare."
              : photos.map((photo) => photo.fileName ?? "Selected image").join(" · ")}
          </Text>
        </Pressable>

        <Disclosure title="Special handling" summary={[fragile && "Fragile", temperatureControlled && "Chilled"].filter(Boolean).join(" · ") || "Fragile items or temperature control"}>
        <ToggleRow label="Fragile item" value={fragile} onValueChange={setFragile} />
        <ToggleRow
          label="Temperature control required"
          value={temperatureControlled}
          onValueChange={setTemperatureControlled}
        />
        {temperatureControlled ? (
          <View style={styles.twoColumns}>
            <Field
              compact
              inputMode="decimal"
              label="Minimum °C"
              onChangeText={setMinimumTemperature}
              value={minimumTemperature}
            />
            <Field
              compact
              inputMode="decimal"
              label="Maximum °C"
              onChangeText={setMaximumTemperature}
              value={maximumTemperature}
            />
          </View>
        ) : null}
        </Disclosure>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={!valid || submitting}
          onPress={() => void continueToPickup()}
          style={({ pressed }) => [
            styles.primaryAction,
            (!valid || pressed) && styles.actionMuted,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryActionText}>{params.flow === "send" ? "Review delivery" : "Continue to pickup"}</Text>
          )}
        </Pressable>
      </ScrollView>
    </TransparentPage>
  );
}

function Field({
  label,
  compact = false,
  ...inputProps
}: ComponentProps<typeof TextInput> & { label: string; compact?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.field, styles.inputField, compact && styles.compactField, focused && styles.fieldFocused]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...inputProps}
        accessibilityLabel={inputProps.accessibilityLabel ?? label}
        onFocus={(event) => { setFocused(true); inputProps.onFocus?.(event); }}
        onBlur={(event) => { setFocused(false); inputProps.onBlur?.(event); }}
        placeholderTextColor={palette.subtle}
        style={[styles.input, inputProps.multiline && styles.multiline]}
      />
    </View>
  );
}

function ToggleRow({
  label,
  value,
  onValueChange,
}: {
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      style={({ pressed }) => [
        styles.toggleRow,
        pressed ? styles.toggleRowPressed : null,
      ]}
    >
      <View style={styles.toggleIcon}><Ionicons name={label === "Fragile item" ? "heart-outline" : "snow-outline"} color={palette.brand} size={22} /></View><Text style={styles.toggleLabel}>{label}</Text>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.toggleTrack, value ? styles.toggleTrackActive : null]}
      >
        <View
          style={[styles.toggleThumb, value ? styles.toggleThumbActive : null]}
        />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: palette.canvas },
  page: { alignSelf: "center", maxWidth: 480, paddingBottom: 40, paddingHorizontal: space.lg, paddingTop: 14, width: "100%" },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 44, alignSelf: "flex-start" },
  back: { color: colours.primary, fontFamily: type.label, fontSize: 14 },
  formHero: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 },
  heroCopy: { flex: 1 },
  heroArt: { backgroundColor: "#E5F2E8", borderRadius: 24, width: 72, height: 80, alignItems: "center", justifyContent: "center", transform: [{ rotate: "5deg" }] },
  kicker: { color: colours.primary, fontFamily: type.strong, fontSize: 11, marginBottom: 7, letterSpacing: 0.7, textTransform: "uppercase" },
  title: { color: colours.text, fontFamily: type.display, fontSize: 28, letterSpacing: -0.9, lineHeight: 32 },
  step: { color: colours.muted, fontFamily: type.body, fontSize: 12, lineHeight: 18, marginTop: 8 },
  steps: { flexDirection: "row", gap: 8, marginBottom: 22, marginTop: 18 },
  stepItem: { flex: 1, gap: 7 },
  stepLine: { height: 5, borderRadius: 5, backgroundColor: palette.outline },
  stepLineActive: { backgroundColor: palette.brand },
  stepLabel: { color: palette.muted, fontFamily: type.label, fontSize: 11 },
  stepLabelActive: { color: palette.brand, fontFamily: type.strong },
  field: { marginBottom: 18, width: "100%" },
  inputField: { backgroundColor: "#EFF2F8", borderWidth: 1.5, borderColor: "#EFF2F8", borderRadius: 18, padding: 13 },
  fieldFocused: { borderColor: palette.brand, backgroundColor: "#F8FAFF" },
  compactField: { width: "48%" },
  fieldLabel: { color: palette.muted, fontFamily: type.label, fontSize: 11, marginBottom: 6 },
  input: { color: colours.text, fontFamily: type.label, fontSize: 16, minHeight: 28, padding: 0, outlineWidth: 0 },
  categoryGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  categoryOption: {
    backgroundColor: palette.surface,
    borderColor: colours.border,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 13,
  },
  categoryOptionSelected: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
  },
  categoryText: {
    color: colours.muted,
    fontFamily: type.label,
    fontSize: 12,
  },
  categoryTextSelected: { color: palette.white },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  twoColumns: { flexDirection: "row", justifyContent: "space-between" },
  photoArea: { alignItems: "center", backgroundColor: "#E8EDFF", borderRadius: radius.large, marginBottom: 16, padding: 24, gap: 5 },
  photoTitle: { color: colours.primary, fontSize: 17, fontFamily: type.strong },
  photoHelp: { color: colours.muted, fontFamily: type.body, fontSize: 12, lineHeight: 18, marginTop: 6, textAlign: "center" },
  toggleRow: { alignItems: "center", backgroundColor: "#F3F5FA", borderRadius: 18, flexDirection: "row", gap: 10, justifyContent: "space-between", marginBottom: space.sm, minHeight: 68, paddingHorizontal: 12, paddingVertical: 14 },
  toggleIcon: { backgroundColor: palette.white, width: 32, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  toggleRowPressed: { backgroundColor: palette.surfaceMuted },
  toggleLabel: { color: colours.text, flex: 1, fontSize: 14, fontFamily: type.label, lineHeight: 20, paddingRight: 2 },
  toggleTrack: { backgroundColor: palette.surfaceMuted, borderColor: palette.outline, borderRadius: radius.pill, borderWidth: 1, flexShrink: 0, height: 30, padding: 3, width: 52 },
  toggleTrackActive: { backgroundColor: palette.brand, borderColor: palette.brand },
  toggleThumb: { backgroundColor: palette.white, borderRadius: radius.pill, height: 22, width: 22, ...shadow.card },
  toggleThumbActive: { transform: [{ translateX: 20 }] },
  error: { color: colours.error, fontSize: 14, marginTop: 16, textAlign: "center" },
  primaryAction: { alignItems: "center", backgroundColor: palette.brand, borderRadius: 18, justifyContent: "center", marginTop: 20, minHeight: 58 },
  primaryActionText: { color: palette.white, fontFamily: type.strong, fontSize: 16 },
  actionMuted: { opacity: 0.55 },
});
