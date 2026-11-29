import {
  Stack,
  useGlobalSearchParams,
  usePathname,
} from "expo-router";
import {
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { BlurView } from "expo-blur";
import "../lib/locationTracking";
import { AccountOnboarding } from "../components/AccountOnboarding";
import { AuthScreen } from "../components/AuthScreen";
import { FirstRunTourGate } from "../components/FirstRunTourGate";
import {
  BiometricLockScreen,
  BiometricSetupPrompt,
} from "../components/BiometricSecurity";
import { PushLifecycle } from "../components/PushLifecycle";
import {
  type AppMode,
  PersistentBottomNav,
} from "../components/PersistentBottomNav";
import { getOwnRoles } from "../lib/marketplace";
import { palette } from "../lib/theme";
import { AuthProvider, useAuth } from "../providers/AuthProvider";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  if (!fontsLoaded && !fontError) {
    return <GateStatus title="Starting ONYA" />;
  }

  return (
    <AuthProvider>
      <PushLifecycle />
      <SessionGate />
      <BiometricSetupPrompt />
    </AuthProvider>
  );
}

function SessionGate() {
  const pathname = usePathname();
  const {
    biometricEnabled,
    biometricLoading,
    biometricLocked,
    loading,
    onboardingError,
    onboardingLoading,
    onboardingStatus,
    refreshOnboarding,
    session,
  } = useAuth();
  if (loading || biometricLoading || (session && onboardingLoading)) {
    return <GateStatus title="Loading your account" />;
  }
  if (pathname === "/policies" || pathname === "/payment-return") {
    return <Stack screenOptions={{ headerShown: false }} />;
  }
  if (__DEV__ && pathname === "/dev-role") {
    return <Stack screenOptions={{ headerShown: false }} />;
  }
  if (!session) return <AuthScreen />;
  if (biometricEnabled && biometricLocked) return <BiometricLockScreen />;
  if (!onboardingStatus) {
    return (
      <GateStatus
        message={
          onboardingError ??
          "Your account setup isn't available yet. Check your connection and try again."
        }
        onRetry={() => void refreshOnboarding().catch(() => undefined)}
        title="Account setup unavailable"
      />
    );
  }
  if (onboardingStatus && !onboardingStatus.completed) {
    return (
      <AccountOnboarding
        initialStatus={onboardingStatus}
        onComplete={refreshOnboarding}
      />
    );
  }
  return (
    <FirstRunTourGate userId={session.user.id}>
      <AuthenticatedAppShell />
    </FirstRunTourGate>
  );
}

function GateStatus({
  message,
  onRetry,
  title,
}: {
  message?: string;
  onRetry?: () => void;
  title: string;
}) {
  return (
    <View style={styles.gate}>
      <View accessibilityRole={message ? "alert" : undefined} style={styles.gateCard}>
        {onRetry ? (
          <View style={styles.gateIcon}>
            <Text style={styles.gateIconText}>!</Text>
          </View>
        ) : (
          <ActivityIndicator color={palette.brand} size="large" />
        )}
        <Text style={styles.gateTitle}>{title}</Text>
        {message ? <Text style={styles.gateMessage}>{message}</Text> : null}
        {onRetry ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={styles.gateAction}
          >
            <Text style={styles.gateActionText}>Try again</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function AuthenticatedAppShell() {
  const pathname = usePathname();
  const immersive = pathname === "/how-onya-works";
  const params = useGlobalSearchParams<{ mode?: string }>();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<AppMode>(() =>
    inferredMode(pathname, params.mode, "customer"),
  );

  useEffect(() => {
    const explicitMode =
      params.mode === "carrier" || params.mode === "customer"
        ? params.mode
        : null;
    if (explicitMode) {
      setMode(explicitMode);
      return;
    }

    const inferred = inferredMode(pathname, undefined, mode);
    if (inferred !== mode) {
      setMode(inferred);
      return;
    }

    if (pathname === "/") {
      let active = true;
      void getOwnRoles().then((roles) => {
        if (active && roles.includes("carrier")) setMode("carrier");
      }).catch((caught: unknown) => {
        console.error("Unable to infer ONYA workspace mode", caught);
      });
      return () => {
        active = false;
      };
    }
  }, [mode, params.mode, pathname]);

  return (
    <View style={styles.appShell}>
      <StatusBar
        backgroundColor="transparent"
        barStyle="dark-content"
        translucent
      />
      <View
        style={[
          styles.appContent,
          immersive ? styles.appContentImmersive : null,
          immersive
            ? null
            : { paddingBottom: 64 + Math.max(insets.bottom, 0) },
        ]}
      >
        <Stack screenOptions={{ headerShown: false }} />
      </View>
      {!immersive ? <PersistentBottomNav mode={mode} /> : null}
      <TransparentStatusHeader />
    </View>
  );
}

function TransparentStatusHeader() {
  const insets = useSafeAreaInsets();
  return (
    <View
      pointerEvents="none"
      style={[styles.statusHeader, { height: insets.top + 8 }]}
    >
      <BlurView intensity={26} style={styles.statusBlur} tint="light" />
      <View style={styles.statusFade} />
    </View>
  );
}

function inferredMode(
  pathname: string,
  requestedMode: string | undefined,
  fallback: AppMode,
): AppMode {
  if (requestedMode === "carrier" || requestedMode === "customer") {
    return requestedMode;
  }
  if (
    pathname.startsWith("/trips/") ||
    pathname.startsWith("/marketplace/") ||
    pathname === "/earn" ||
    pathname === "/navigation" ||
    pathname === "/verification"
  ) {
    return "carrier";
  }
  if (
    pathname.startsWith("/requests/") ||
    pathname.startsWith("/reviews/") ||
    pathname === "/business" ||
    pathname === "/business-runs" ||
    pathname.startsWith("/distribution")
  ) {
    return "customer";
  }
  return fallback;
}

const styles = StyleSheet.create({
  appShell: { backgroundColor: "#FFFFFF", flex: 1 },
  appContent: { flex: 1, paddingBottom: 60 },
  appContentImmersive: { paddingBottom: 0 },
  statusBlur: {
    bottom: 6,
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  statusFade: {
    backgroundColor: "rgba(255,255,255,0.28)",
    bottom: 0,
    height: 12,
    left: 0,
    opacity: 0.45,
    position: "absolute",
    right: 0,
  },
  statusHeader: {
    left: 0,
    maxWidth: 560,
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 100,
  },
  gate: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  gateCard: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 24,
    borderWidth: 1,
    maxWidth: 360,
    padding: 28,
    width: "100%",
  },
  gateIcon: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderRadius: 999,
    height: 46,
    justifyContent: "center",
    width: 46,
  },
  gateIconText: {
    color: palette.brand,
    fontSize: 24,
    fontWeight: "700",
  },
  gateTitle: {
    color: palette.ink,
    fontSize: 20,
    fontWeight: "700",
    marginTop: 16,
    textAlign: "center",
  },
  gateMessage: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    textAlign: "center",
  },
  gateAction: {
    backgroundColor: palette.ink,
    borderRadius: 999,
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  gateActionText: {
    color: palette.white,
    fontSize: 14,
    fontWeight: "700",
  },
});
