import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { palette } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";
import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";

export function BiometricLockScreen() {
  const { biometricLabel, signOut, unlockWithBiometrics } = useAuth();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function unlock() {
    setWorking(true);
    setError(null);
    try {
      const unlocked = await unlockWithBiometrics();
      if (!unlocked) setError(`${biometricLabel} did not recognise you.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to unlock.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <EdgeToEdgeSafeArea bottomColor={palette.black} topColor={palette.cobalt}>
      <View style={styles.lockPage}>
        <View style={styles.lockBrandRow}>
          <Text style={styles.lockBrand}>ONYA</Text>
          <Text style={styles.lockSignal}>SECURE SESSION</Text>
        </View>
        <View style={styles.lockContent}>
          <View style={styles.faceFrame}>
            <Ionicons color={palette.cobalt} name="scan-outline" size={64} />
          </View>
          <Text style={styles.lockTitle}>WELCOME BACK.</Text>
          <Text style={styles.lockCopy}>
            Your account is still signed in. Use {biometricLabel} to open ONYA.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={working}
            onPress={() => void unlock()}
            style={({ pressed }) => [
              styles.unlockButton,
              pressed ? styles.pressed : null,
            ]}
          >
            {working ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <>
                <Ionicons color={palette.white} name="scan-outline" size={25} />
                <Text style={styles.unlockButtonText}>
                  UNLOCK WITH {biometricLabel.toUpperCase()}
                </Text>
              </>
            )}
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => void signOut()}
            style={styles.accountSwitch}
          >
            <Text style={styles.accountSwitchText}>USE A DIFFERENT ACCOUNT</Text>
          </Pressable>
        </View>
      </View>
    </EdgeToEdgeSafeArea>
  );
}

export function BiometricSetupPrompt() {
  const {
    biometricAvailable,
    biometricEnabled,
    biometricLabel,
    biometricLocked,
    enableBiometricLock,
    onboardingStatus,
    session,
  } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible =
    Boolean(session) &&
    onboardingStatus?.completed === true &&
    biometricAvailable &&
    !biometricEnabled &&
    !biometricLocked &&
    !dismissed;

  async function enable() {
    setWorking(true);
    setError(null);
    try {
      const enabled = await enableBiometricLock();
      if (!enabled) {
        setError(`${biometricLabel} setup was cancelled.`);
      }
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : `Unable to enable ${biometricLabel}.`,
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => setDismissed(true)}
      transparent
      visible={visible}
    >
      <View style={styles.modalScrim}>
        <View style={styles.setupCard}>
          <View style={styles.setupIndex}>
            <Ionicons color={palette.white} name="scan-outline" size={34} />
          </View>
          <Text style={styles.setupSignal}>QUICK, PROTECTED ACCESS</Text>
          <Text style={styles.setupTitle}>
            OPEN ONYA WITH {biometricLabel.toUpperCase()}.
          </Text>
          <Text style={styles.setupCopy}>
            Stay signed in and unlock the app securely when you return. Your
            biometric data never leaves this iPhone.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={working}
            onPress={() => void enable()}
            style={({ pressed }) => [
              styles.setupPrimary,
              pressed ? styles.pressed : null,
            ]}
          >
            {working ? (
              <ActivityIndicator color={palette.white} />
            ) : (
              <>
                <Text style={styles.setupPrimaryText}>
                  ENABLE {biometricLabel.toUpperCase()}
                </Text>
                <Ionicons
                  color={palette.white}
                  name="arrow-forward-outline"
                  size={24}
                />
              </>
            )}
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={working}
            onPress={() => setDismissed(true)}
            style={styles.setupSecondary}
          >
            <Text style={styles.setupSecondaryText}>NOT NOW</Text>
          </Pressable>
          {error ? <Text style={styles.error}>{error}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  accountSwitch: { marginTop: 22, padding: 12 },
  accountSwitchText: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    letterSpacing: 1.4,
  },
  error: {
    color: palette.coral,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    marginTop: 14,
    textAlign: "center",
  },
  faceFrame: {
    alignItems: "center",
    backgroundColor: palette.white,
    height: 116,
    justifyContent: "center",
    width: 116,
  },
  lockBrand: {
    color: palette.white,
    fontFamily: "Inter_800ExtraBold",
    fontSize: 42,
    letterSpacing: -3,
  },
  lockBrandRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 24,
  },
  lockContent: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: 28,
  },
  lockCopy: {
    color: palette.white,
    fontFamily: "Inter_400Regular",
    fontSize: 17,
    lineHeight: 25,
    marginTop: 12,
    maxWidth: 330,
    textAlign: "center",
  },
  lockPage: { backgroundColor: palette.cobalt, flex: 1 },
  lockSignal: {
    color: palette.white,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.7,
  },
  lockTitle: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 42,
    marginTop: 28,
  },
  modalScrim: {
    alignItems: "center",
    backgroundColor: "rgba(7, 9, 16, 0.78)",
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  pressed: { opacity: 0.72 },
  setupCard: {
    backgroundColor: palette.white,
    borderColor: palette.outline,
    borderWidth: 1,
    maxWidth: 420,
    padding: 24,
    width: "100%",
  },
  setupCopy: {
    color: palette.ink,
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 23,
    marginTop: 12,
  },
  setupIndex: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    height: 62,
    justifyContent: "center",
    width: 62,
  },
  setupPrimary: {
    alignItems: "center",
    backgroundColor: palette.cobalt,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 24,
    minHeight: 62,
    paddingHorizontal: 18,
  },
  setupPrimaryText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    letterSpacing: 1.4,
  },
  setupSecondary: {
    alignItems: "center",
    borderColor: palette.outline,
    borderWidth: 1,
    marginTop: 10,
    padding: 15,
  },
  setupSecondaryText: {
    color: palette.black,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    letterSpacing: 1.4,
  },
  setupSignal: {
    color: palette.cobalt,
    fontFamily: "Inter_600SemiBold",
    fontSize: 12,
    letterSpacing: 1.7,
    marginTop: 22,
  },
  setupTitle: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 35,
    lineHeight: 40,
    marginTop: 8,
  },
  unlockButton: {
    alignItems: "center",
    backgroundColor: palette.black,
    flexDirection: "row",
    gap: 12,
    justifyContent: "center",
    marginTop: 30,
    minHeight: 66,
    paddingHorizontal: 22,
    width: "100%",
  },
  unlockButtonText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    letterSpacing: 1.2,
  },
});
