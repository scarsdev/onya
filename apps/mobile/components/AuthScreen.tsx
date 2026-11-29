import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { Link } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { demoAccessEnabled } from "../lib/supabase";
import { palette } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";
import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";

export function AuthScreen() {
  const {
    configured,
    sendMagicLink,
    signInDemoCarrier,
    signInDemoCustomer,
    signInWithApple,
  } = useAuth();
  const [email, setEmail] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [submitting, setSubmitting] = useState<
    "apple" | "magic" | "customer" | "carrier" | null
  >(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (Platform.OS === "ios") {
      void AppleAuthentication.isAvailableAsync().then((available) => {
        if (active) setAppleAvailable(available);
      });
    }
    return () => {
      active = false;
    };
  }, []);

  async function run(
    action: "apple" | "magic" | "customer" | "carrier",
    operation: () => Promise<void>,
  ) {
    setSubmitting(action);
    setError(null);
    setMessage(null);
    try {
      await operation();
      if (action === "magic") {
        Keyboard.dismiss();
        setMessage("Check your email for your secure ONYA sign-in link.");
      }
    } catch (caught) {
      if (
        action === "apple" &&
        typeof caught === "object" &&
        caught != null &&
        "code" in caught &&
        caught.code === "ERR_REQUEST_CANCELED"
      ) {
        return;
      }
      setError(caught instanceof Error ? caught.message : "Sign-in failed");
    } finally {
      setSubmitting(null);
    }
  }

  const canSendLink =
    configured && accepted && email.includes("@") && !submitting;

  return (
    <EdgeToEdgeSafeArea bottomColor={palette.canvas} topColor={palette.canvas}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.shell}
      >
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <Text style={styles.brand}>ONYA</Text>
              <View style={styles.networkMark}>
                <Ionicons color={palette.brand} name="git-network-outline" size={24} />
              </View>
            </View>
            <Text style={styles.signalLabel}>REGIONAL DELIVERY NETWORK</Text>
            <Text style={styles.title}>
              Send it with someone already going that way.
            </Text>
            <View style={styles.routeHint}>
              <View style={styles.routeNode} />
              <View style={styles.routeLine} />
              <View style={[styles.routeNode, styles.routeNodeEnd]} />
            </View>
            <Text style={styles.subtitle}>
              Real routes. Real people. One protected marketplace.
            </Text>
          </View>

          <View style={styles.form}>
            {!configured ? (
              <View style={styles.configurationError}>
                <Text style={styles.configurationTitle}>SERVICE OFFLINE</Text>
                <Text style={styles.configurationText}>
                  Start ONYA with its Supabase development environment.
                </Text>
              </View>
            ) : null}

            <Text style={styles.formTitle}>ENTER THE NETWORK</Text>
            <Text style={styles.formIntro}>
              Sign in once. ONYA keeps your protected session ready on this
              device.
            </Text>

            <View style={styles.acceptanceRow}>
              <Switch
                accessibilityLabel="Accept policies"
                onValueChange={setAccepted}
                trackColor={{ false: palette.outline, true: palette.cobalt }}
                thumbColor={palette.white}
                value={accepted}
              />
              <Text style={styles.acceptanceText}>
                I accept the Terms, Privacy Policy and Prohibited Items Policy.
              </Text>
            </View>

            {appleAvailable ? (
              <View style={!accepted ? styles.appleButtonMuted : undefined}>
                <AppleAuthentication.AppleAuthenticationButton
                  buttonStyle={
                    AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                  }
                  buttonType={
                    AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                  }
                  cornerRadius={14}
                  onPress={() => {
                    if (!accepted) {
                      setError("Accept ONYA’s policies before signing in.");
                      return;
                    }
                    void run("apple", signInWithApple);
                  }}
                  style={styles.appleButton}
                />
              </View>
            ) : null}

            <View style={styles.fallbackHeader}>
              <Text style={styles.fallbackLabel}>OR USE EMAIL</Text>
              <View style={styles.fallbackRule} />
            </View>
            <Text style={styles.fallbackCopy}>
              We’ll send one secure link. After that, this device keeps you
              signed in.
            </Text>
            <Text style={styles.label}>EMAIL ADDRESS</Text>
            <View style={styles.inputFrame}>
              <Ionicons color={palette.black} name="mail-outline" size={20} />
              <TextInput
                accessibilityLabel="Email address"
                autoCapitalize="none"
                autoComplete="email"
                inputMode="email"
                onChangeText={(value) => {
                  setEmail(value);
                  setMessage(null);
                  setError(null);
                }}
                placeholder="you@example.com"
                placeholderTextColor={palette.subtle}
                style={styles.input}
                value={email}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={!canSendLink}
              onPress={() => void run("magic", () => sendMagicLink(email))}
              style={({ pressed }) => [
                styles.primaryButton,
                (!canSendLink || pressed) ? styles.buttonMuted : null,
              ]}
            >
              {submitting === "magic" ? (
                <ActivityIndicator color={palette.white} />
              ) : message ? (
                <>
                  <Text style={styles.primaryButtonText}>SECURE LINK SENT</Text>
                  <Ionicons color={palette.white} name="checkmark-outline" size={24} />
                </>
              ) : (
                <>
                  <Text style={styles.primaryButtonText}>SEND SECURE LINK</Text>
                  <Ionicons color={palette.white} name="arrow-forward-outline" size={24} />
                </>
              )}
            </Pressable>

            {message ? <Text style={styles.success}>{message}</Text> : null}
            {error ? <Text style={styles.error}>{error}</Text> : null}

            {demoAccessEnabled ? (
              <>
                <View style={styles.demoHeader}>
                  <Text style={styles.demoLabel}>DEVELOPMENT ACCESS</Text>
                  <View style={styles.demoRule} />
                </View>
                <View style={styles.demoActions}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!configured || Boolean(submitting)}
                    onPress={() => void run("customer", signInDemoCustomer)}
                    style={({ pressed }) => [
                      styles.demoButton,
                      pressed ? styles.demoButtonPressed : null,
                    ]}
                  >
                    {submitting === "customer" ? (
                      <ActivityIndicator color={palette.black} />
                    ) : (
                      <>
                        <Text style={styles.demoIndex}>01</Text>
                        <Text style={styles.demoButtonText}>CUSTOMER</Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={!configured || Boolean(submitting)}
                    onPress={() => void run("carrier", signInDemoCarrier)}
                    style={({ pressed }) => [
                      styles.demoButton,
                      styles.demoButtonCoral,
                      pressed ? styles.demoButtonPressed : null,
                    ]}
                  >
                    {submitting === "carrier" ? (
                      <ActivityIndicator color={palette.black} />
                    ) : (
                      <>
                        <Text style={styles.demoIndex}>02</Text>
                        <Text style={styles.demoButtonText}>CARRIER</Text>
                      </>
                    )}
                  </Pressable>
                </View>
              </>
            ) : null}

            <View style={styles.privacyNote}>
              <Ionicons color={palette.black} name="lock-closed-outline" size={20} />
              <Text style={styles.privacyText}>
                Exact addresses and contact details stay private until a
                delivery is accepted and paid.
              </Text>
            </View>
            <Link href="/policies" style={styles.footer}>
              TERMS / PRIVACY / PROHIBITED ITEMS
            </Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </EdgeToEdgeSafeArea>
  );
}

const styles = StyleSheet.create({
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
    minHeight: 330,
    padding: 20,
  },
  heroTop: {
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
  networkMark: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 999,
    borderWidth: 1,
    height: 44,
    justifyContent: "center",
    width: 44,
  },
  signalLabel: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1.8,
    marginTop: 26,
  },
  title: {
    color: palette.ink,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 39,
    letterSpacing: -2,
    lineHeight: 41,
    marginTop: 10,
  },
  routeHint: { alignItems: "center", flexDirection: "row", marginTop: 24 },
  routeNode: {
    backgroundColor: palette.brand,
    borderColor: palette.brand,
    borderRadius: 999,
    borderWidth: 1,
    height: 16,
    width: 16,
  },
  routeNodeEnd: { backgroundColor: palette.ink },
  routeLine: { backgroundColor: palette.outline, flex: 1, height: 2 },
  subtitle: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    marginTop: 10,
  },
  form: { backgroundColor: palette.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 40 },
  configurationError: {
    backgroundColor: palette.coral,
    marginBottom: 18,
    padding: 14,
  },
  configurationTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
  },
  configurationText: {
    color: palette.black,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    marginTop: 3,
  },
  formTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 27,
  },
  formIntro: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  appleButton: {
    height: 54,
    marginTop: 18,
    width: "100%",
  },
  appleButtonMuted: { opacity: 0.48 },
  fallbackHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 24,
  },
  fallbackLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.2,
  },
  fallbackRule: { backgroundColor: palette.black, flex: 1, height: 1 },
  fallbackCopy: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  label: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
    marginBottom: 7,
    marginTop: 20,
  },
  inputFrame: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    borderRadius: 16,
    flexDirection: "row",
    minHeight: 54,
    paddingHorizontal: 12,
  },
  input: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    paddingHorizontal: 10,
    paddingVertical: 12,
  },
  acceptanceRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  acceptanceText: {
    color: palette.muted,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
  },
  primaryButton: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 18,
    minHeight: 54,
    paddingHorizontal: 16,
  },
  buttonMuted: { opacity: 0.4 },
  primaryButtonText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 15,
    letterSpacing: 1.3,
  },
  demoHeader: {
    alignItems: "center",
    flexDirection: "row",
    gap: 10,
    marginTop: 28,
  },
  demoLabel: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
  },
  demoRule: { backgroundColor: palette.black, flex: 1, height: 1 },
  demoActions: { flexDirection: "row", marginTop: 12 },
  demoButton: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 16,
    flex: 1,
    gap: 4,
    minHeight: 76,
    padding: 12,
  },
  demoButtonCoral: { backgroundColor: palette.surfaceMuted },
  demoButtonPressed: { opacity: 0.65 },
  demoIndex: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 24,
  },
  demoButtonText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
  },
  success: {
    backgroundColor: palette.brandSoft,
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    marginTop: 16,
    padding: 12,
  },
  error: {
    backgroundColor: palette.coral,
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    marginTop: 16,
    padding: 12,
  },
  privacyNote: {
    alignItems: "flex-start",
    borderColor: palette.outline,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
    padding: 12,
  },
  privacyText: {
    color: palette.black,
    flex: 1,
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
  },
  footer: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1,
    marginTop: 20,
    textAlign: "center",
  },
});
