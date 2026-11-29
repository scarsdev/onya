import AsyncStorage from "@react-native-async-storage/async-storage";
import * as LocalAuthentication from "expo-local-authentication";
import { Platform } from "react-native";

const BIOMETRIC_LOCK_KEY = "onya.security.biometric-lock.v1";

export interface BiometricCapability {
  available: boolean;
  label: "Face ID" | "Touch ID" | "Biometrics";
}

export async function getBiometricCapability(): Promise<BiometricCapability> {
  if (Platform.OS === "web") {
    return { available: false, label: "Biometrics" };
  }

  const [hasHardware, isEnrolled, supportedTypes] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
    LocalAuthentication.supportedAuthenticationTypesAsync(),
  ]);

  const label = supportedTypes.includes(
    LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION,
  )
    ? "Face ID"
    : supportedTypes.includes(
          LocalAuthentication.AuthenticationType.FINGERPRINT,
        )
      ? "Touch ID"
      : "Biometrics";

  return {
    available: hasHardware && isEnrolled && supportedTypes.length > 0,
    label,
  };
}

export async function isBiometricLockEnabled() {
  return (await AsyncStorage.getItem(BIOMETRIC_LOCK_KEY)) === "enabled";
}

export async function setBiometricLockEnabled(enabled: boolean) {
  if (enabled) {
    await AsyncStorage.setItem(BIOMETRIC_LOCK_KEY, "enabled");
  } else {
    await AsyncStorage.removeItem(BIOMETRIC_LOCK_KEY);
  }
}

export async function authenticateWithBiometrics(
  label: BiometricCapability["label"],
) {
  const result = await LocalAuthentication.authenticateAsync({
    biometricsSecurityLevel: "strong",
    cancelLabel: "Cancel",
    disableDeviceFallback: false,
    fallbackLabel: "Use Passcode",
    promptMessage: `Unlock ONYA with ${label}`,
    promptSubtitle: "Your delivery account stays signed in.",
  });

  return result.success;
}
