import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { Link } from "expo-router";
import type { ComponentProps } from "react";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  completeOnboarding,
  LOCAL_TEST_PHONE,
  LOCAL_TEST_PHONE_CODE,
  sendPhoneVerificationCode,
  uploadProfilePhoto,
  verifyPhoneVerificationCode,
} from "../lib/onboarding";
import type {
  AccountKind,
  OnboardingStatus,
} from "../lib/onboarding";
import {
  CARRIER_FOCUS_OPTIONS,
  type CarrierFocus,
} from "../lib/carrierProfile";
import type { VehicleType } from "../lib/marketplace";
import { demoAccessEnabled } from "../lib/supabase";
import { palette } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";
import { HomeHero } from "./HomeDiscovery";

const accountOptions: Array<{
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  kind: AccountKind;
  label: string;
}> = [
  {
    description: "Send goods and book regional deliveries.",
    icon: "cube-outline",
    kind: "customer",
    label: "CUSTOMER",
  },
  {
    description: "Carry deliveries on routes you already drive.",
    icon: "car-outline",
    kind: "carrier",
    label: "CARRIER",
  },
  {
    description: "Manage repeat supply and replenishment runs.",
    icon: "business-outline",
    kind: "business",
    label: "BUSINESS",
  },
];

const vehicleOptions: Array<{ label: string; value: VehicleType }> = [
  { label: "CAR", value: "car" },
  { label: "UTE", value: "ute" },
  { label: "SMALL VAN", value: "small_van" },
  { label: "LARGE VAN", value: "large_van" },
  { label: "REFRIGERATED", value: "refrigerated_van" },
  { label: "TRUCK", value: "truck" },
];

export function AccountOnboarding({
  initialStatus,
  onComplete,
  initialAccountKind,
}: {
  initialStatus: OnboardingStatus;
  onComplete: () => Promise<void>;
  initialAccountKind?: AccountKind;
}) {
  const { signOut } = useAuth();
  const [accountKind, setAccountKind] = useState<AccountKind>(initialAccountKind ?? "customer");
  const [fullName, setFullName] = useState(
    initialStatus.profile.full_name === "New ONYA member"
      ? ""
      : initialStatus.profile.full_name,
  );
  const [homeTown, setHomeTown] = useState(
    initialStatus.profile.home_town === "Not set"
      ? ""
      : initialStatus.profile.home_town,
  );
  const [postcode, setPostcode] = useState(
    initialStatus.profile.postcode === "0000"
      ? ""
      : initialStatus.profile.postcode,
  );
  const [phone, setPhone] = useState(initialStatus.phone ?? "");
  const [phoneVerified, setPhoneVerified] = useState(
    initialStatus.phone_verified,
  );
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [photoPath, setPhotoPath] = useState(
    initialStatus.profile.profile_photo_path ?? "",
  );
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [licenceState, setLicenceState] = useState("NSW");
  const [licenceExpiry, setLicenceExpiry] = useState("");
  const [vehicleType, setVehicleType] =
    useState<VehicleType>("small_van");
  const [vehicleDescription, setVehicleDescription] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [refrigerated, setRefrigerated] = useState(false);
  const [carrierFocuses, setCarrierFocuses] = useState<CarrierFocus[]>([
    "flexible",
  ]);
  const [businessName, setBusinessName] = useState("");
  const [abn, setAbn] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = useMemo(() => {
    const common =
      fullName.trim().length >= 2 &&
      homeTown.trim().length >= 2 &&
      /^\d{4}$/.test(postcode.trim()) &&
      phoneVerified &&
      Boolean(photoPath) &&
      accepted;
    if (!common) return false;
    if (accountKind === "carrier") {
      return (
        carrierFocuses.length > 0 &&
        /^[A-Za-z]{2,3}$/.test(licenceState.trim()) &&
        /^\d{4}-\d{2}-\d{2}$/.test(licenceExpiry) &&
        vehicleDescription.trim().length >= 2 &&
        registrationNumber.trim().length >= 2
      );
    }
    if (accountKind === "business") {
      return (
        businessName.trim().length >= 2 &&
        abn.replace(/\D/g, "").length === 11
      );
    }
    return true;
  }, [
    abn,
    accepted,
    accountKind,
    businessName,
    carrierFocuses,
    fullName,
    homeTown,
    licenceExpiry,
    licenceState,
    phoneVerified,
    photoPath,
    postcode,
    registrationNumber,
    vehicleDescription,
  ]);

  async function choosePhoto() {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library access is required to add your profile photo.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: true,
      aspect: [1, 1],
      base64: Platform.OS !== "web",
      mediaTypes: ["images"],
      quality: 0.82,
      selectionLimit: 1,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    setWorking("photo");
    try {
      setPhotoPath(await uploadProfilePhoto(asset));
      setPhotoUri(asset.uri);
      setNotice("Profile photo added.");
    } catch (caught) {
      setError(errorMessage(caught, "Could not upload your profile photo"));
    } finally {
      setWorking(null);
    }
  }

  async function sendCode() {
    setWorking("send-code");
    setError(null);
    setNotice(null);
    try {
      setPhone(
        await sendPhoneVerificationCode(phone, {
          useLocalTestPhone: demoAccessEnabled,
        }),
      );
      setCodeSent(true);
      setNotice(
        demoAccessEnabled
          ? `Local test number selected. Enter code ${LOCAL_TEST_PHONE_CODE}.`
          : "We sent a six-digit security code.",
      );
    } catch (caught) {
      setError(errorMessage(caught, "Could not send the security code"));
    } finally {
      setWorking(null);
    }
  }

  async function verifyCode() {
    setWorking("verify-code");
    setError(null);
    setNotice(null);
    try {
      await verifyPhoneVerificationCode(phone, code);
      setPhoneVerified(true);
      setCodeSent(false);
      setNotice("Mobile number verified.");
    } catch (caught) {
      setError(errorMessage(caught, "That security code did not work"));
    } finally {
      setWorking(null);
    }
  }

  async function finish() {
    setWorking("finish");
    setError(null);
    setNotice(null);
    try {
      await completeOnboarding({
        abn,
        accountKind,
        businessName,
        fullName,
        homeTown,
        licenceExpiry,
        licenceState,
        policiesAccepted: accepted,
        postcode,
        profilePhotoPath: photoPath,
        refrigerated,
        registrationNumber,
        vehicleDescription,
        vehicleType,
        carrierFocuses,
      });
      await onComplete();
    } catch (caught) {
      setError(errorMessage(caught, "Could not finish account setup"));
    } finally {
      setWorking(null);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.shell}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.hero, initialAccountKind === "carrier" && styles.earnIntro]}>
            <View style={styles.brandRow}>
              <Text style={styles.brand}>ONYA</Text>
              <Text style={styles.step}>ACCOUNT SETUP</Text>
            </View>
            {initialAccountKind === "carrier" ? (
              <View style={styles.earnWelcome}>
                <HomeHero mode="carrier" />
              </View>
            ) : (
              <Text style={styles.title}>JOIN THE{"\n"}NETWORK.</Text>
            )}
            <Text style={styles.subtitle}>
              {initialAccountKind === "carrier"
                ? "Let’s get you ready. Verify your details below, then find jobs going your way."
                : "A few verified details make every regional handover safer."}
            </Text>
          </View>

          <View style={styles.form}>
            <SectionNumber number="01" title="YOUR DETAILS" />
            <Field
              autoComplete="name"
              label="FULL NAME"
              onChangeText={setFullName}
              placeholder="Your legal name"
              value={fullName}
            />
            <View style={styles.splitRow}>
              <View style={styles.splitWide}>
                <Field
                  label="HOME TOWN"
                  onChangeText={setHomeTown}
                  placeholder="Lismore"
                  value={homeTown}
                />
              </View>
              <View style={styles.splitNarrow}>
                <Field
                  inputMode="numeric"
                  label="POSTCODE"
                  maxLength={4}
                  onChangeText={setPostcode}
                  placeholder="2480"
                  value={postcode}
                />
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => void choosePhoto()}
              style={styles.photoAction}
            >
              <View style={styles.photoPreview}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photo} />
                ) : (
                  <Ionicons
                    color={photoPath ? palette.cobalt : palette.black}
                    name={photoPath ? "checkmark-outline" : "camera-outline"}
                    size={28}
                  />
                )}
              </View>
              <View style={styles.photoCopy}>
                <Text style={styles.photoTitle}>
                  {photoPath ? "PROFILE PHOTO ADDED" : "ADD PROFILE PHOTO"}
                </Text>
                <Text style={styles.photoText}>
                  A clear, recent photo helps people recognise you at handover.
                </Text>
              </View>
              {working === "photo" ? (
                <ActivityIndicator color={palette.cobalt} />
              ) : (
                <Ionicons name="arrow-forward-outline" size={22} />
              )}
            </Pressable>

            <SectionNumber number="02" title="VERIFY YOUR MOBILE" />
            <Field
              autoComplete="tel"
              editable={!phoneVerified}
              inputMode="tel"
              label="AUSTRALIAN MOBILE"
              onChangeText={(value) => {
                setPhone(value);
                setCodeSent(false);
              }}
              placeholder="0412 345 678"
              value={phone}
            />
            {demoAccessEnabled && !phoneVerified ? (
              <Text style={styles.developmentHint}>
                LOCAL BUILD: YOUR NUMBER WILL NOT RECEIVE AN SMS. TAP SEND TO
                USE {LOCAL_TEST_PHONE} · CODE {LOCAL_TEST_PHONE_CODE}
              </Text>
            ) : null}
            {phoneVerified ? (
              <View style={styles.verifiedRow}>
                <Ionicons
                  color={palette.white}
                  name="checkmark-circle-outline"
                  size={22}
                />
                <Text style={styles.verifiedText}>MOBILE VERIFIED</Text>
              </View>
            ) : codeSent ? (
              <View style={styles.codeRow}>
                <TextInput
                  accessibilityLabel="Six-digit security code"
                  inputMode="numeric"
                  maxLength={6}
                  onChangeText={setCode}
                  placeholder="000000"
                  placeholderTextColor={palette.subtle}
                  style={styles.codeInput}
                  value={code}
                />
                <ActionButton
                  busy={working === "verify-code"}
                  disabled={code.length !== 6}
                  label="VERIFY"
                  onPress={() => void verifyCode()}
                />
              </View>
            ) : (
              <ActionButton
                busy={working === "send-code"}
                disabled={!phone.trim()}
                label="SEND SECURITY CODE"
                onPress={() => void sendCode()}
              />
            )}

            {!initialAccountKind ? <>
            <SectionNumber number="03" title="HOW WILL YOU USE ONYA?" />
            <View style={styles.accountGrid}>
              {accountOptions.map((option) => {
                const selected = accountKind === option.kind;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={option.kind}
                    onPress={() => setAccountKind(option.kind)}
                    style={[
                      styles.accountOption,
                      selected ? styles.accountOptionSelected : null,
                    ]}
                  >
                    <Ionicons
                      color={selected ? palette.white : palette.black}
                      name={option.icon}
                      size={25}
                    />
                    <Text
                      style={[
                        styles.accountLabel,
                        selected ? styles.accountTextSelected : null,
                      ]}
                    >
                      {option.label}
                    </Text>
                    <Text
                      style={[
                        styles.accountDescription,
                        selected ? styles.accountTextSelected : null,
                      ]}
                    >
                      {option.description}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            </> : null}
            {accountKind === "carrier" ? (
              <View style={styles.roleDetails}>
                <Text style={styles.roleTitle}>LICENCE + VEHICLE</Text>
                <View style={styles.splitRow}>
                  <View style={styles.splitNarrow}>
                    <Field
                      autoCapitalize="characters"
                      label="STATE"
                      maxLength={3}
                      onChangeText={setLicenceState}
                      placeholder="NSW"
                      value={licenceState}
                    />
                  </View>
                  <View style={styles.splitWide}>
                    <Field
                      label="LICENCE EXPIRY"
                      onChangeText={setLicenceExpiry}
                      placeholder="YYYY-MM-DD"
                      value={licenceExpiry}
                    />
                  </View>
                </View>
                <Text style={styles.fieldLabel}>PRIMARY VEHICLE</Text>
                <View style={styles.choiceWrap}>
                  {vehicleOptions.map((option) => (
                    <Pressable
                      key={option.value}
                      onPress={() => setVehicleType(option.value)}
                      style={[
                        styles.choice,
                        vehicleType === option.value
                          ? styles.choiceSelected
                          : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceText,
                          vehicleType === option.value
                            ? styles.choiceTextSelected
                            : null,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Field
                  label="MAKE + MODEL"
                  onChangeText={setVehicleDescription}
                  placeholder="Toyota HiAce"
                  value={vehicleDescription}
                />
                <Field
                  autoCapitalize="characters"
                  label="REGISTRATION"
                  onChangeText={setRegistrationNumber}
                  placeholder="ABC12D"
                  value={registrationNumber}
                />
                <ToggleRow
                  label="REFRIGERATED / COLD-CHAIN CAPABLE"
                  onValueChange={setRefrigerated}
                  value={refrigerated}
                />
                <Text style={styles.fieldLabel}>YOUR CARRIER FOCUS</Text>
                <Text style={styles.focusHelp}>
                  Pick up to three interests. ONYA will bring the most relevant
                  jobs to your Signals feed without hiding other good work.
                </Text>
                <View style={styles.focusList}>
                  {CARRIER_FOCUS_OPTIONS.map((option) => {
                    const selected = carrierFocuses.includes(option.value);
                    return (
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: selected }}
                        key={option.value}
                        onPress={() => {
                          setCarrierFocuses((current) => {
                            if (selected) {
                              return current.length === 1
                                ? current
                                : current.filter((focus) => focus !== option.value);
                            }
                            if (current.length >= 3) return current;
                            return [...current, option.value];
                          });
                        }}
                        style={[
                          styles.focusOption,
                          selected ? styles.focusOptionSelected : null,
                        ]}
                      >
                        <Ionicons
                          color={selected ? palette.white : palette.ink}
                          name={option.icon as keyof typeof Ionicons.glyphMap}
                          size={20}
                        />
                        <View style={styles.focusCopy}>
                          <Text
                            style={[
                              styles.focusTitle,
                              selected ? styles.focusTextSelected : null,
                            ]}
                          >
                            {option.label}
                          </Text>
                          <Text
                            style={[
                              styles.focusDescription,
                              selected ? styles.focusTextSelected : null,
                            ]}
                          >
                            {option.description}
                          </Text>
                        </View>
                        {selected ? (
                          <Ionicons
                            color={palette.white}
                            name="checkmark-circle"
                            size={20}
                          />
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={styles.roleNote}>
                  Identity, licence and insurance documents are checked in Trust
                  & Safety before you can carry live jobs.
                </Text>
              </View>
            ) : null}

            {accountKind === "business" ? (
              <View style={styles.roleDetails}>
                <Text style={styles.roleTitle}>BUSINESS DETAILS</Text>
                <Field
                  label="TRADING NAME"
                  onChangeText={setBusinessName}
                  placeholder="Northern Table Restaurant"
                  value={businessName}
                />
                <Field
                  inputMode="numeric"
                  label="ABN"
                  maxLength={14}
                  onChangeText={setAbn}
                  placeholder="12 345 678 901"
                  value={abn}
                />
                <Text style={styles.roleNote}>
                  Your ABN is kept private and used for account verification and
                  business-run records.
                </Text>
              </View>
            ) : null}

            <View style={styles.acceptanceRow}>
              <Switch
                accessibilityLabel="Accept ONYA policies"
                onValueChange={setAccepted}
                thumbColor={palette.white}
                trackColor={{ false: palette.outline, true: palette.cobalt }}
                value={accepted}
              />
              <Text style={styles.acceptanceText}>
                I accept the Terms, Privacy Policy and Prohibited Items Policy.
              </Text>
            </View>

            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              accessibilityRole="button"
              disabled={!ready || Boolean(working)}
              onPress={() => void finish()}
              style={[
                styles.finishButton,
                !ready || working ? styles.finishButtonDisabled : null,
              ]}
            >
              {working === "finish" ? (
                <ActivityIndicator color={palette.white} />
              ) : (
                <>
                  <Text style={styles.finishText}>ENTER ONYA</Text>
                  <Ionicons
                    color={palette.white}
                    name="arrow-forward-outline"
                    size={24}
                  />
                </>
              )}
            </Pressable>
            <Link href="/policies" style={styles.policyLink}>
              READ TERMS / PRIVACY / PROHIBITED ITEMS
            </Link>
            <Pressable
              accessibilityRole="button"
              onPress={() => void signOut()}
              style={styles.signOutButton}
            >
              <Text style={styles.signOutText}>SIGN OUT</Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function SectionNumber({ number, title }: { number: string; title: string }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionNumber}>{number}</Text>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionRule} />
    </View>
  );
}

function Field({
  label,
  ...props
}: { label: string } & ComponentProps<typeof TextInput>) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={palette.subtle}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

function ActionButton({
  busy,
  disabled,
  label,
  onPress,
}: {
  busy: boolean;
  disabled: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || busy}
      onPress={onPress}
      style={[styles.actionButton, disabled ? styles.actionButtonDisabled : null]}
    >
      {busy ? (
        <ActivityIndicator color={palette.white} />
      ) : (
        <Text style={styles.actionButtonText}>{label}</Text>
      )}
    </Pressable>
  );
}

function ToggleRow({
  label,
  onValueChange,
  value,
}: {
  label: string;
  onValueChange: (value: boolean) => void;
  value: boolean;
}) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch
        onValueChange={onValueChange}
        thumbColor={palette.white}
        trackColor={{ false: palette.outline, true: palette.cobalt }}
        value={value}
      />
    </View>
  );
}

function errorMessage(caught: unknown, fallback: string) {
  if (!(caught instanceof Error)) return fallback;
  if (
    caught.message.includes("Unable to get SMS provider") ||
    caught.message.includes('"status":500')
  ) {
    return "Mobile verification is temporarily unavailable. Please try again.";
  }
  return caught.message || fallback;
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  shell: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    maxWidth: 480,
    width: "100%",
  },
  page: { backgroundColor: palette.canvas },
  hero: {
    backgroundColor: palette.canvas,
    minHeight: 286,
    paddingHorizontal: 20,
    paddingVertical: 22,
  },
  earnIntro: { minHeight: 0, paddingTop: 8, paddingBottom: 22 },
  earnWelcome: { marginTop: 18 },
  brandRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  brand: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 34,
    letterSpacing: -1.8,
  },
  step: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  title: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 40,
    letterSpacing: -2,
    lineHeight: 42,
    marginTop: 38,
  },
  subtitle: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 16,
    maxWidth: 330,
  },
  form: { backgroundColor: palette.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 44 },
  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    marginBottom: 16,
    marginTop: 12,
  },
  sectionNumber: {
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  sectionTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    letterSpacing: 0.8,
    marginLeft: 10,
  },
  sectionRule: {
    backgroundColor: palette.outline,
    flex: 1,
    height: 1,
    marginLeft: 12,
  },
  field: { flex: 1, marginBottom: 14 },
  fieldLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  input: {
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: 16,
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 15,
    minHeight: 52,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  splitRow: { flexDirection: "row", gap: 10 },
  splitWide: { flex: 1.6 },
  splitNarrow: { flex: 1 },
  photoAction: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    borderRadius: 20,
    flexDirection: "row",
    marginBottom: 22,
    padding: 12,
  },
  photoPreview: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    height: 62,
    justifyContent: "center",
    overflow: "hidden",
    width: 62,
  },
  photo: { height: "100%", width: "100%" },
  photoCopy: { flex: 1, marginHorizontal: 12 },
  photoTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    letterSpacing: 0.5,
  },
  photoText: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  actionButton: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    justifyContent: "center",
    minHeight: 50,
    paddingHorizontal: 16,
  },
  actionButtonDisabled: { opacity: 0.35 },
  actionButtonText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.8,
  },
  codeRow: { flexDirection: "row", gap: 10 },
  codeInput: {
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: 16,
    flex: 1,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 22,
    letterSpacing: 4,
    minHeight: 50,
    paddingHorizontal: 12,
  },
  verifiedRow: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 16,
    flexDirection: "row",
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  verifiedText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 0.8,
  },
  developmentHint: {
    color: palette.subtle,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
    marginBottom: 9,
    marginTop: -6,
  },
  accountGrid: { gap: 8 },
  accountOption: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 20,
    borderWidth: 1,
    minHeight: 96,
    padding: 13,
  },
  accountOptionSelected: { backgroundColor: palette.cobalt },
  accountLabel: {
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    letterSpacing: 0.7,
    marginTop: 8,
  },
  accountDescription: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  accountTextSelected: { color: palette.white },
  roleDetails: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 20,
    marginTop: 12,
    padding: 14,
  },
  roleTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 18,
    marginBottom: 12,
  },
  choiceWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 14,
  },
  choice: {
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  choiceSelected: { backgroundColor: palette.brand },
  choiceText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  choiceTextSelected: { color: palette.white },
  toggleRow: {
    alignItems: "center",
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 10,
  },
  toggleLabel: {
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.6,
  },
  focusHelp: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 10,
    marginTop: -2,
  },
  focusList: { gap: 8, marginBottom: 12 },
  focusOption: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 60,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  focusOptionSelected: { backgroundColor: palette.cobalt, borderColor: palette.cobalt },
  focusCopy: { flex: 1 },
  focusTitle: { fontFamily: "Inter_700Bold", fontSize: 13 },
  focusDescription: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  focusTextSelected: { color: palette.white },
  roleNote: {
    color: palette.subtle,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 11,
  },
  acceptanceRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
  },
  acceptanceText: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 17,
  },
  notice: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    marginTop: 14,
  },
  error: {
    backgroundColor: palette.coral,
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 13,
    marginTop: 14,
    padding: 11,
  },
  finishButton: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 999,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginTop: 20,
    minHeight: 60,
  },
  finishButtonDisabled: { opacity: 0.3 },
  finishText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    letterSpacing: 1,
  },
  policyLink: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.5,
    marginTop: 18,
    textAlign: "center",
    textDecorationLine: "underline",
  },
  signOutButton: {
    alignItems: "center",
    marginTop: 20,
    padding: 10,
  },
  signOutText: {
    color: palette.subtle,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 0.8,
    textDecorationLine: "underline",
  },
});
