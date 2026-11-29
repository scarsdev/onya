import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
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

import { TransparentPage } from "../components/TransparentPage";
import {
  getMyCarrierVerification,
  submitCarrierVerification,
  uploadVerificationDocument,
} from "../lib/verification";
import type {
  CarrierVerificationStatus,
  MyCarrierVerification,
  VerificationDocument,
  VerificationDocumentType,
} from "../lib/verification";
import { palette } from "../lib/theme";

const requirements: Array<{
  description: string;
  expiring: boolean;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  type: VerificationDocumentType;
}> = [
  {
    description: "Government-issued photo identification.",
    expiring: false,
    icon: "person-outline",
    label: "Identity",
    type: "identity",
  },
  {
    description: "Current licence matching your carrier profile.",
    expiring: true,
    icon: "card-outline",
    label: "Driver licence",
    type: "driver_licence",
  },
  {
    description: "Policy evidence for the registered delivery vehicle.",
    expiring: true,
    icon: "shield-checkmark-outline",
    label: "Vehicle insurance",
    type: "vehicle_insurance",
  },
  {
    description: "Refrigeration or insulated-cargo capability evidence.",
    expiring: true,
    icon: "snow-outline",
    label: "Cold-chain capability",
    type: "cold_chain",
  },
];

const statusLabels: Record<CarrierVerificationStatus, string> = {
  action_required: "Action required",
  not_started: "Not verified",
  pending: "Under review",
  verified: "Verified",
};

export default function CarrierVerificationScreen() {
  const router = useRouter();
  const [data, setData] = useState<MyCarrierVerification>({
    documents: [],
    verification: null,
  });
  const [expiryDates, setExpiryDates] = useState<
    Record<VerificationDocumentType, string>
  >(() => ({
    cold_chain: futureDate(1),
    driver_licence: futureDate(3),
    identity: "",
    vehicle_insurance: futureDate(1),
  }));
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await getMyCarrierVerification());
    } catch (caught) {
      setError(errorMessage(caught, "Could not load verification"));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load();
    }, [load]),
  );

  const documentsByType = useMemo(
    () =>
      new Map(
        data.documents.map((document) => [
          document.document_type,
          document,
        ]),
      ),
    [data.documents],
  );
  const completeCount = requirements.filter((requirement) =>
    documentsByType.has(requirement.type),
  ).length;
  const status = data.verification?.status ?? "not_started";

  async function chooseDocument(requirement: (typeof requirements)[number]) {
    setError(null);
    setNotice(null);
    if (
      requirement.expiring &&
      !/^\d{4}-\d{2}-\d{2}$/.test(expiryDates[requirement.type])
    ) {
      setError("Enter the expiry date as YYYY-MM-DD before uploading.");
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library access is required to upload verification evidence.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      allowsMultipleSelection: false,
      base64: Platform.OS !== "web",
      mediaTypes: ["images"],
      quality: 0.85,
      selectionLimit: 1,
    });
    if (result.canceled || !result.assets[0]) return;

    setWorking(requirement.type);
    try {
      await uploadVerificationDocument({
        asset: result.assets[0],
        documentType: requirement.type,
        expiresOn: requirement.expiring
          ? expiryDates[requirement.type]
          : null,
      });
      setNotice(`${requirement.label} uploaded for review.`);
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Document upload failed"));
    } finally {
      setWorking(null);
    }
  }

  async function submit() {
    setWorking("submit");
    setError(null);
    setNotice(null);
    try {
      await submitCarrierVerification();
      setNotice("Verification submitted. ONYA Operations will review all four checks.");
      await load();
    } catch (caught) {
      setError(errorMessage(caught, "Verification submission failed"));
    } finally {
      setWorking(null);
    }
  }

  if (loading && !data.verification) {
    return (
      <TransparentPage style={styles.safeArea}>
        <View style={styles.loading}>
          <ActivityIndicator color={palette.coral} />
        </View>
      </TransparentPage>
    );
  }

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.page}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.topBar}>
            <Pressable
              accessibilityLabel="Back to profile"
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.backAction}
            >
              <Ionicons color={palette.ink} name="arrow-back-outline" size={22} />
              <Text style={styles.backText}>Account</Text>
            </Pressable>
            <Text style={styles.brand}>ONYA</Text>
          </View>
          <Text style={styles.kicker}>Trust & safety</Text>
          <Text style={styles.title}>Carrier verification</Text>
          <View style={styles.statusRow}>
            <View
              style={[
                styles.statusBadge,
                status === "verified" ? styles.statusVerified : null,
              ]}
            >
              <Ionicons
                color={palette.black}
                name={
                  status === "verified"
                    ? "shield-checkmark"
                    : "shield-outline"
                }
                size={17}
              />
              <Text style={styles.statusText}>{statusLabels[status]}</Text>
            </View>
            <Text style={styles.statusProgress}>{completeCount} of 4 checks</Text>
          </View>
        </View>

        <View style={styles.progressPanel}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${(completeCount / requirements.length) * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.progressMeta}>
            Complete all four requirements before submitting for review.
          </Text>
        </View>

        {status === "verified" ? (
          <View style={styles.verifiedNotice}>
            <Ionicons color={palette.success} name="checkmark-circle" size={26} />
            <View style={styles.verifiedNoticeCopy}>
              <Text style={styles.verifiedNoticeTitle}>Great — verified!</Text>
              <Text style={styles.verifiedNoticeBody}>
                Your verified carrier badge is now visible in the marketplace.
              </Text>
            </View>
          </View>
        ) : null}

        <View style={styles.requirementList}>
          {requirements.map((requirement, index) => {
            const document = documentsByType.get(requirement.type);
            return (
              <RequirementCard
                document={document}
                expiryDate={expiryDates[requirement.type]}
                index={index}
                key={requirement.type}
                onExpiryChange={(value) =>
                  setExpiryDates((current) => ({
                    ...current,
                    [requirement.type]: value,
                  }))
                }
                onUpload={() => void chooseDocument(requirement)}
                requirement={requirement}
                working={working === requirement.type}
              />
            );
          })}
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={completeCount !== requirements.length || Boolean(working)}
          onPress={() => void submit()}
          style={[
            styles.submitAction,
            (completeCount !== requirements.length || Boolean(working)) &&
              styles.submitDisabled,
          ]}
        >
          {working === "submit" ? (
          <ActivityIndicator color={palette.white} />
          ) : (
            <>
              <Text style={styles.submitText}>Submit for review</Text>
              <Ionicons color={palette.white} name="arrow-forward-outline" size={25} />
            </>
          )}
        </Pressable>

        <View style={styles.privacyNote}>
          <Ionicons color={palette.cobalt} name="lock-closed-outline" size={21} />
          <Text style={styles.privacyText}>
            Documents are private. Marketplace users only see your final verification
            badge—not the underlying files or document numbers.
          </Text>
        </View>
      </ScrollView>
    </TransparentPage>
  );
}

function RequirementCard({
  document,
  expiryDate,
  index,
  onExpiryChange,
  onUpload,
  requirement,
  working,
}: {
  document?: VerificationDocument;
  expiryDate: string;
  index: number;
  onExpiryChange: (value: string) => void;
  onUpload: () => void;
  requirement: (typeof requirements)[number];
  working: boolean;
}) {
  const stateLabel = document
    ? sentenceCaseState(document.status)
    : "Not uploaded";
  return (
    <View style={styles.requirementCard}>
      <View style={styles.requirementIndex}>
        <Text style={styles.requirementIndexText}>
          {String(index + 1).padStart(2, "0")}
        </Text>
        <Ionicons color={palette.black} name={requirement.icon} size={24} />
      </View>
      <View style={styles.requirementBody}>
        <View style={styles.requirementHeading}>
          <Text style={styles.requirementLabel}>{requirement.label}</Text>
          <Text
            style={[
              styles.requirementState,
              document ? styles.requirementStateUploaded : null,
            ]}
          >
            {stateLabel}
          </Text>
        </View>
        <Text style={styles.requirementDescription}>{requirement.description}</Text>
        {requirement.expiring ? (
          <View style={styles.expiryRow}>
            <Text style={styles.expiryLabel}>Expiry</Text>
            <TextInput
              accessibilityLabel={`${requirement.label} expiry date`}
              editable={!working}
              maxLength={10}
              onChangeText={onExpiryChange}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={palette.subtle}
              style={styles.expiryInput}
              value={document?.expires_on ?? expiryDate}
            />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={working}
          onPress={onUpload}
          style={[styles.uploadAction, working && styles.uploadDisabled]}
        >
          {working ? (
            <ActivityIndicator color={palette.white} />
          ) : (
            <>
              <Ionicons color={palette.white} name="camera-outline" size={19} />
              <Text style={styles.uploadText}>
                {document ? "Replace evidence" : "Add photo evidence"}
              </Text>
            </>
          )}
        </Pressable>
        {document?.review_note ? (
          <Text style={styles.reviewNote}>{document.review_note}</Text>
        ) : null}
      </View>
    </View>
  );
}

function sentenceCaseState(value: string) {
  const spaced = value.replaceAll("_", " ");
  return `${spaced.charAt(0).toUpperCase()}${spaced.slice(1)}`;
}

function futureDate(years: number) {
  const value = new Date();
  value.setFullYear(value.getFullYear() + years);
  return value.toISOString().slice(0, 10);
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
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    maxWidth: 560,
    paddingBottom: 44,
    width: "100%",
  },
  loading: { alignItems: "center", flex: 1, justifyContent: "center" },
  hero: { backgroundColor: palette.canvas, paddingBottom: 24 },
  topBar: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 58,
    paddingHorizontal: 16,
  },
  backAction: { alignItems: "center", flexDirection: "row", gap: 7, minHeight: 44 },
  backText: {
    color: palette.ink,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  brand: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 25,
    letterSpacing: -1.5,
  },
  kicker: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    paddingHorizontal: 16,
  },
  title: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 36,
    letterSpacing: -1.1,
    lineHeight: 42,
    marginTop: 7,
    paddingHorizontal: 16,
  },
  statusRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
    paddingHorizontal: 16,
  },
  statusBadge: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  statusVerified: { backgroundColor: palette.brandSoft },
  statusText: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  statusProgress: {
    color: palette.muted,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
  progressPanel: { backgroundColor: palette.surface, borderRadius: 20, marginHorizontal: 16, padding: 16 },
  progressTrack: { backgroundColor: palette.surfaceMuted, borderRadius: 999, height: 8, overflow: "hidden" },
  progressFill: { backgroundColor: palette.brand, borderRadius: 999, height: 8 },
  progressMeta: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 16,
    marginTop: 9,
  },
  verifiedNotice: {
    alignItems: "center",
    backgroundColor: "#E8F5EE",
    borderColor: "#B7DEC8",
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 16,
  },
  verifiedNoticeCopy: { flex: 1 },
  verifiedNoticeTitle: {
    color: palette.success,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  verifiedNoticeBody: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  requirementList: { gap: 12, marginTop: 16, paddingHorizontal: 16 },
  requirementCard: {
    backgroundColor: palette.white,
    borderBottomColor: palette.outline,
    borderBottomWidth: 0,
    borderRadius: 20,
    flexDirection: "row",
    overflow: "hidden",
  },
  requirementIndex: {
    alignItems: "center",
    backgroundColor: palette.surfaceMuted,
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingVertical: 14,
    width: 58,
  },
  requirementIndexText: {
    color: palette.cobalt,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  requirementBody: { flex: 1, padding: 14 },
  requirementHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  requirementLabel: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  requirementState: {
    color: palette.coral,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  requirementStateUploaded: { color: palette.cobalt },
  requirementDescription: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  expiryRow: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    flexDirection: "row",
    borderRadius: 10,
    marginTop: 10,
    minHeight: 38,
  },
  expiryLabel: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    paddingHorizontal: 10,
  },
  expiryInput: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    paddingHorizontal: 8,
    textAlign: "right",
  },
  uploadAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    marginTop: 10,
    minHeight: 42,
  },
  uploadDisabled: { opacity: 0.45 },
  uploadText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 12,
  },
  reviewNote: {
    color: palette.danger,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 16,
    marginTop: 8,
  },
  notice: {
    backgroundColor: palette.brandSoft,
    borderRadius: 12,
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 17,
    margin: 16,
    padding: 12,
  },
  error: {
    color: palette.danger,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    lineHeight: 17,
    marginHorizontal: 16,
    marginTop: 12,
  },
  submitAction: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    flexDirection: "row",
    gap: 10,
    justifyContent: "center",
    marginHorizontal: 16,
    marginTop: 18,
    minHeight: 56,
  },
  submitDisabled: { backgroundColor: palette.outline },
  submitText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
  },
  privacyNote: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 10,
    margin: 16,
  },
  privacyText: {
    color: palette.muted,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
  },
});
