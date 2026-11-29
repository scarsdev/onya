import { Ionicons } from "@expo/vector-icons";
import { Link, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../components/TransparentPage";
import {
  addBusinessTeamMember,
  getBusinessWorkspace,
  openBusinessBillingPortal,
  removeBusinessTeamMember,
  startBusinessSubscription,
} from "../lib/businessAccount";
import type {
  BusinessTeamRole,
  BusinessWorkspace,
} from "../lib/businessAccount";
import { palette, radius, shadow, space, type, typeSize } from "../lib/theme";

const assignableRoles: Array<Exclude<BusinessTeamRole, "owner">> = [
  "manager",
  "dispatcher",
  "viewer",
];

export default function BusinessAccountScreen() {
  const [workspace, setWorkspace] = useState<BusinessWorkspace | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] =
    useState<Exclude<BusinessTeamRole, "owner">>("dispatcher");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setWorkspace(await getBusinessWorkspace());
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function addMember() {
    if (!email.trim()) return;
    setWorking("add");
    setError("");
    setNotice("");
    try {
      setWorkspace(await addBusinessTeamMember(email, role));
      setEmail("");
      setNotice("Team access added");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking("");
    }
  }

  async function removeMember(userId: string) {
    setWorking(userId);
    setError("");
    setNotice("");
    try {
      setWorkspace(await removeBusinessTeamMember(userId));
      setNotice("Team access removed");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking("");
    }
  }

  async function openBilling() {
    setWorking("billing");
    setError("");
    try {
      const active = ["active", "trialing", "past_due"].includes(
        workspace?.subscription.status ?? "",
      );
      const url = active
        ? await openBusinessBillingPortal()
        : await startBusinessSubscription();
      await Linking.openURL(url);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setWorking("");
    }
  }

  const canManage =
    workspace?.business.my_role === "owner" ||
    workspace?.business.my_role === "manager";
  const isOwner = workspace?.business.my_role === "owner";

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.topRow}>
          <Link href="/business-runs" style={styles.back}>
            ← Business runs
          </Link>
          <Text style={styles.brand}>ONYA Business</Text>
        </View>

        {loading ? (
          <ActivityIndicator color={palette.cobalt} style={styles.loader} />
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        {workspace ? (
          <>
            <View style={styles.hero}>
              <Text style={styles.kicker}>Team operations</Text>
              <Text style={styles.title}>{workspace.business.trading_name}</Text>
              <Text style={styles.heroMeta}>
                ABN {workspace.business.abn} ·{" "}
                {workspace.business.my_role.toUpperCase()}
              </Text>
              <View style={styles.statRow}>
                <View>
                  <Text style={styles.statValue}>{workspace.members.length}</Text>
                  <Text style={styles.statLabel}>Team members</Text>
                </View>
                <View>
                  <Text style={styles.statValue}>
                    {workspace.subscription.status === "active"
                      ? "PLUS"
                      : "CORE"}
                  </Text>
                  <Text style={styles.statLabel}>Current plan</Text>
                </View>
              </View>
            </View>

            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Your team</Text>
              <Text style={styles.sectionCount}>
                {workspace.members.length} active
              </Text>
            </View>

            {workspace.members.map((member) => (
              <View key={member.user_id} style={styles.member}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {member.full_name.slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.memberCopy}>
                  <Text style={styles.memberName}>{member.full_name}</Text>
                  <Text style={styles.memberEmail}>{member.email}</Text>
                </View>
                <View style={styles.memberActions}>
                  <Text style={styles.role}>{member.role.toUpperCase()}</Text>
                  {canManage && member.role !== "owner" ? (
                    <Pressable
                      accessibilityLabel={`Remove ${member.full_name}`}
                      disabled={working === member.user_id}
                      onPress={() => void removeMember(member.user_id)}
                    >
                      <Ionicons
                        color={palette.coral}
                        name="close-circle-outline"
                        size={24}
                      />
                    </Pressable>
                  ) : null}
                </View>
              </View>
            ))}

            {canManage ? (
              <View style={styles.invite}>
                <Text style={styles.inviteTitle}>Add a verified ONYA user</Text>
                <Text style={styles.inviteHint}>
                  Enter the email on their existing account. Access starts
                  immediately and can be removed here.
                </Text>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  onChangeText={setEmail}
                  placeholder="team@yourbusiness.com"
                  placeholderTextColor={palette.subtle}
                  style={styles.input}
                  value={email}
                />
                <View style={styles.roles}>
                  {assignableRoles.map((candidate) => (
                    <Pressable
                      key={candidate}
                      onPress={() => setRole(candidate)}
                      style={[
                        styles.roleChoice,
                        role === candidate ? styles.roleChoiceActive : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.roleChoiceText,
                          role === candidate
                            ? styles.roleChoiceTextActive
                            : null,
                        ]}
                      >
                        {candidate[0]?.toUpperCase()}{candidate.slice(1)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  disabled={working === "add" || !email.trim()}
                  onPress={() => void addMember()}
                  style={styles.primary}
                >
                  {working === "add" ? (
                    <ActivityIndicator color={palette.white} />
                  ) : (
                    <Text style={styles.primaryText}>Add to team</Text>
                  )}
                </Pressable>
              </View>
            ) : null}

            <View style={styles.plan}>
              <View style={styles.planTop}>
                <View>
                  <Text style={styles.planKicker}>Business Plus</Text>
                  <Text style={styles.planPrice}>$49 / month</Text>
                </View>
                <Text style={styles.planStatus}>
                  {workspace.subscription.status.replace("_", " ").toUpperCase()}
                </Text>
              </View>
              <Text style={styles.planCopy}>
                Team dispatch, recurring-run automation and priority business
                support. Ratings, verification and Power Carrier badges stay
                earned—never bought.
              </Text>
              {isOwner ? (
                <Pressable
                  disabled={working === "billing"}
                  onPress={() => void openBilling()}
                  style={styles.billingButton}
                >
                  <Text style={styles.billingButtonText}>
                    {["active", "trialing", "past_due"].includes(
                      workspace.subscription.status,
                    )
                      ? "Manage billing"
                      : "Start Business Plus"}
                  </Text>
                  <Ionicons
                    color={palette.black}
                    name="open-outline"
                    size={18}
                  />
                </Pressable>
              ) : null}
            </View>
          </>
        ) : null}
      </ScrollView>
    </TransparentPage>
  );
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : "Something went wrong";
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  page: { gap: space.lg, padding: space.lg, paddingBottom: 48 },
  topRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  back: { color: palette.cobalt, fontSize: 13, fontFamily: type.label },
  brand: { color: palette.ink, fontSize: 13, fontFamily: type.strong },
  loader: { marginVertical: 80 },
  error: { color: palette.danger, fontSize: 14, fontFamily: "Inter_700Bold" },
  notice: { color: palette.cobalt, fontSize: 13, fontFamily: type.label },
  hero: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    gap: 8,
    padding: 22,
    ...shadow.card,
  },
  kicker: { color: palette.brand, fontSize: typeSize.meta, fontFamily: type.label },
  title: { color: palette.ink, fontSize: 34, fontFamily: type.display },
  heroMeta: { color: palette.muted, fontSize: 12, fontFamily: type.label },
  statRow: {
    borderTopColor: palette.outline,
    borderTopWidth: 1,
    flexDirection: "row",
    gap: 46,
    marginTop: 12,
    paddingTop: 16,
  },
  statValue: { color: palette.ink, fontSize: 22, fontFamily: type.strong },
  statLabel: { color: palette.muted, fontSize: 12, fontFamily: type.label },
  sectionHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  sectionTitle: { color: palette.ink, fontSize: 20, fontFamily: type.strong },
  sectionCount: { color: palette.subtle, fontSize: 12, fontFamily: type.label },
  member: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    flexDirection: "row",
    gap: 12,
    padding: 14,
  },
  avatar: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 22,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  avatarText: { color: palette.cobalt, fontSize: 18, fontFamily: "Inter_800ExtraBold" },
  memberCopy: { flex: 1 },
  memberName: { color: palette.black, fontSize: 15, fontFamily: "Inter_800ExtraBold" },
  memberEmail: { color: palette.muted, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20, marginTop: 2 },
  memberActions: { alignItems: "flex-end", gap: 6 },
  role: { color: palette.cobalt, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  invite: {
    backgroundColor: palette.surfaceMuted,
    borderRadius: 20,
    gap: 12,
    padding: 18,
  },
  inviteTitle: { color: palette.ink, fontSize: 14, fontFamily: type.strong },
  inviteHint: { color: palette.muted, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 20 },
  input: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 16,
    borderWidth: 1,
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  roles: { flexDirection: "row", gap: 6 },
  roleChoice: {
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  roleChoiceActive: {
    backgroundColor: palette.cobalt,
    borderColor: palette.cobalt,
  },
  roleChoiceText: { color: palette.muted, fontSize: 12, fontFamily: "Inter_600SemiBold" },
  roleChoiceTextActive: { color: palette.white },
  primary: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    borderRadius: 16,
    minHeight: 48,
    justifyContent: "center",
  },
  primaryText: { color: palette.white, fontSize: 13, fontFamily: type.strong },
  plan: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    gap: 14,
    padding: 18,
  },
  planTop: {
    alignItems: "flex-start",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  planKicker: { color: palette.cobalt, fontSize: 13, fontFamily: type.label },
  planPrice: { color: palette.ink, fontSize: 24, fontFamily: type.strong },
  planStatus: { color: palette.cobalt, fontSize: 12, fontFamily: type.label },
  planCopy: { color: palette.muted, fontFamily: "Inter_400Regular", fontSize: 16, lineHeight: 24 },
  billingButton: {
    alignItems: "center",
    backgroundColor: palette.white,
    borderRadius: 16,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 14,
  },
  billingButtonText: { color: palette.ink, fontSize: 12, fontFamily: type.strong },
});
