import type { Session } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { AppState, Linking, Platform } from "react-native";

import {
  authenticateWithBiometrics,
  getBiometricCapability,
  isBiometricLockEnabled,
  setBiometricLockEnabled,
} from "../lib/biometricLock";
import {
  demoAccessEnabled,
  hasSupabaseConfiguration,
  requireSupabase,
  supabase,
} from "../lib/supabase";
import {
  flushLocationQueue,
  stopDeliveryTracking,
} from "../lib/locationTracking";
import {
  getOnboardingStatus,
  type OnboardingStatus,
} from "../lib/onboarding";
import { disableCurrentPushToken } from "../lib/pushNotifications";

interface AuthContextValue {
  biometricAvailable: boolean;
  biometricEnabled: boolean;
  biometricLabel: "Face ID" | "Touch ID" | "Biometrics";
  biometricLoading: boolean;
  biometricLocked: boolean;
  configured: boolean;
  disableBiometricLock: () => Promise<void>;
  enableBiometricLock: () => Promise<boolean>;
  loading: boolean;
  onboardingError: string | null;
  onboardingLoading: boolean;
  onboardingStatus: OnboardingStatus | null;
  refreshOnboarding: () => Promise<void>;
  session: Session | null;
  sendMagicLink: (email: string) => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInDemoCustomer: () => Promise<void>;
  signInDemoCarrier: () => Promise<void>;
  signOut: () => Promise<void>;
  unlockWithBiometrics: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const demoCredentials = __DEV__ ? {
  carrier: {
    email: "carrier@demo.onya.local",
    password: "OnyaDemo2026!",
  },
  customer: {
    email: "customer@demo.onya.local",
    password: "OnyaDemo2026!",
  },
} as const : null;

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(hasSupabaseConfiguration);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLabel, setBiometricLabel] =
    useState<AuthContextValue["biometricLabel"]>("Biometrics");
  const [biometricLoading, setBiometricLoading] = useState(
    Platform.OS !== "web",
  );
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [onboardingLoading, setOnboardingLoading] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [onboardingStatus, setOnboardingStatus] =
    useState<OnboardingStatus | null>(null);
  const sessionRef = useRef<Session | null>(null);
  const preparedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    let active = true;

    void Promise.all([
      getBiometricCapability(),
      isBiometricLockEnabled(),
    ])
      .then(([capability, enabled]) => {
        if (!active) return;
        setBiometricAvailable(capability.available);
        setBiometricLabel(capability.label);
        setBiometricEnabled(enabled && capability.available);
        setBiometricLocked(enabled && capability.available);
      })
      .catch((caught: unknown) => {
        console.error("Unable to prepare biometric security", caught);
      })
      .finally(() => {
        if (active) setBiometricLoading(false);
      });

    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" && sessionRef.current) {
        setBiometricLocked(true);
      }
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const refreshOnboarding = useCallback(async () => {
    setOnboardingLoading(true);
    setOnboardingError(null);
    try {
      setOnboardingStatus(await getOnboardingStatus());
    } catch (caught) {
      console.error("Unable to load ONYA account setup", caught);
      setOnboardingError(
        "We couldn't load your account setup. Check your connection and try again.",
      );
      throw caught;
    } finally {
      setOnboardingLoading(false);
    }
  }, []);

  const prepareSession = useCallback(
    (nextSession: Session | null) => {
      const userId = nextSession?.user.id ?? null;
      if (!userId) {
        preparedUserIdRef.current = null;
        return;
      }
      if (preparedUserIdRef.current === userId) return;
      preparedUserIdRef.current = userId;
      void flushLocationQueue().catch(() => undefined);
      void refreshOnboarding().catch(() => undefined);
    },
    [refreshOnboarding],
  );

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    const authClient = supabase;
    let active = true;
    void authClient.auth
      .getSession()
      .then(async ({ data, error: sessionError }) => {
        if (sessionError) {
          console.error("Unable to restore ONYA session", sessionError);
        }
        const autoDemoRole = String(
          process.env.EXPO_PUBLIC_AUTO_SIGN_IN_DEMO ?? "",
        );
        if (
          demoAccessEnabled &&
          demoCredentials &&
          !data.session &&
          (autoDemoRole === "customer" || autoDemoRole === "carrier")
        ) {
          const { error } = await authClient.auth.signInWithPassword(
            demoCredentials[autoDemoRole],
          );
          if (error) {
            console.error("Unable to start ONYA demo session", error);
          }
        } else if (active) {
          setSession(data.session);
          prepareSession(data.session);
        }
      })
      .catch((caught: unknown) => {
        console.error("Unable to initialise ONYA authentication", caught);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = authClient.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
      if (nextSession) {
        prepareSession(nextSession);
      } else {
        prepareSession(null);
        setOnboardingError(null);
        setOnboardingStatus(null);
        setOnboardingLoading(false);
      }
    });

    async function handleAuthCallback(url: string | null) {
      if (Platform.OS === "web" || !url) return;

      const callbackUrl = new URL(url);
      const normalizedPath = callbackUrl.pathname.replace(/^\/+/, "");

      if (
        demoAccessEnabled &&
        demoCredentials &&
        (callbackUrl.hostname === "dev-role" || normalizedPath === "dev-role")
      ) {
        const role = callbackUrl.searchParams.get("role") === "carrier"
          ? "carrier"
          : "customer";
        const { error } = await authClient.auth.signInWithPassword(
          demoCredentials[role],
        );
        if (error) console.error("Unable to switch ONYA demo role", error);
        return;
      }

      if (!url.startsWith("onya://auth/callback")) return;

      const code = callbackUrl.searchParams.get("code");

      if (code) {
        const { error } = await authClient.auth.exchangeCodeForSession(code);
        if (error) console.error("Unable to exchange ONYA auth code", error);
        return;
      }

      const fragment = new URLSearchParams(callbackUrl.hash.replace(/^#/, ""));
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");

      if (accessToken && refreshToken) {
        const { error } = await authClient.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) console.error("Unable to establish ONYA session", error);
      }
    }

    let linkingSubscription: ReturnType<typeof Linking.addEventListener> | null =
      null;

    if (Platform.OS !== "web") {
      void Linking.getInitialURL().then(handleAuthCallback);
      linkingSubscription = Linking.addEventListener("url", ({ url }) => {
        void handleAuthCallback(url);
      });
    }

    return () => {
      active = false;
      subscription.unsubscribe();
      linkingSubscription?.remove();
    };
  }, [prepareSession]);

  const sendMagicLink = useCallback(async (email: string) => {
    const client = requireSupabase();
    const acceptedAt = new Date().toISOString();
    const { error } = await client.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        data: { policies_accepted_at: acceptedAt },
        emailRedirectTo:
          Platform.OS === "web"
            ? window.location.origin
            : process.env.EXPO_PUBLIC_AUTH_REDIRECT_URL ??
              "onya://auth/callback",
      },
    });

    if (error) throw error;
  }, []);

  const signInWithApple = useCallback(async () => {
    if (Platform.OS !== "ios") {
      throw new Error("Sign in with Apple is available in the ONYA iPhone app.");
    }

    const client = requireSupabase();
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      throw new Error("Apple did not return a secure identity token.");
    }

    const { error } = await client.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
    });
    if (error) throw error;

    const givenName = credential.fullName?.givenName?.trim() || null;
    const familyName = credential.fullName?.familyName?.trim() || null;
    const fullName = [givenName, familyName].filter(Boolean).join(" ");
    const acceptedAt = new Date().toISOString();

    const { error: metadataError } = await client.auth.updateUser({
      data: {
        ...(fullName
          ? {
              family_name: familyName,
              full_name: fullName,
              given_name: givenName,
            }
          : {}),
        policies_accepted_at: acceptedAt,
      },
    });
    if (metadataError) throw metadataError;
  }, []);

  const unlockWithBiometrics = useCallback(async () => {
    if (!biometricAvailable) return false;
    const unlocked = await authenticateWithBiometrics(biometricLabel);
    if (unlocked) setBiometricLocked(false);
    return unlocked;
  }, [biometricAvailable, biometricLabel]);

  const enableBiometricLock = useCallback(async () => {
    if (!biometricAvailable) return false;
    const confirmed = await authenticateWithBiometrics(biometricLabel);
    if (!confirmed) return false;
    await setBiometricLockEnabled(true);
    setBiometricEnabled(true);
    setBiometricLocked(false);
    return true;
  }, [biometricAvailable, biometricLabel]);

  const disableBiometricLock = useCallback(async () => {
    await setBiometricLockEnabled(false);
    setBiometricEnabled(false);
    setBiometricLocked(false);
  }, []);

  const signInDemoCustomer = useCallback(async () => {
    if (!demoAccessEnabled || !demoCredentials) throw new Error("Demo sign-in is only available in local development.");
    const client = requireSupabase();
    const { error } = await client.auth.signInWithPassword(
      demoCredentials.customer,
    );

    if (error) throw error;
  }, []);

  const signInDemoCarrier = useCallback(async () => {
    if (!demoAccessEnabled || !demoCredentials) throw new Error("Demo sign-in is only available in local development.");
    const client = requireSupabase();
    const { error } = await client.auth.signInWithPassword(
      demoCredentials.carrier,
    );

    if (error) throw error;
  }, []);

  const signOut = useCallback(async () => {
    const client = requireSupabase();
    await stopDeliveryTracking();
    await disableCurrentPushToken().catch(() => false);
    const { error } = await client.auth.signOut();
    if (error) throw error;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      biometricAvailable,
      biometricEnabled,
      biometricLabel,
      biometricLoading,
      biometricLocked,
      configured: hasSupabaseConfiguration,
      disableBiometricLock,
      enableBiometricLock,
      loading,
      onboardingError,
      onboardingLoading,
      onboardingStatus,
      refreshOnboarding,
      session,
      sendMagicLink,
      signInWithApple,
      signInDemoCarrier,
      signInDemoCustomer,
      signOut,
      unlockWithBiometrics,
    }),
    [
      biometricAvailable,
      biometricEnabled,
      biometricLabel,
      biometricLoading,
      biometricLocked,
      disableBiometricLock,
      enableBiometricLock,
      loading,
      onboardingError,
      onboardingLoading,
      onboardingStatus,
      refreshOnboarding,
      sendMagicLink,
      session,
      signInWithApple,
      signInDemoCarrier,
      signInDemoCustomer,
      signOut,
      unlockWithBiometrics,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
