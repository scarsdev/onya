import { Link, Redirect, useRouter } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { AccountOnboarding } from "../components/AccountOnboarding";
import { palette, space, type } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";

export default function EarnSetupScreen() {
  const router = useRouter();
  const { onboardingStatus, refreshOnboarding } = useAuth();

  if (!onboardingStatus) return <ActivityIndicator accessibilityLabel="Loading your account" />;
  if (onboardingStatus.roles.includes("carrier")) {
    return <Redirect href="/?mode=carrier&tab=signals" />;
  }

  return (
    <View style={styles.page}>
      <Link href="/?mode=customer" asChild>
        <Pressable style={styles.back} accessibilityRole="link">
          <Text style={styles.backText}>← Back to Send</Text>
        </Pressable>
      </Link>
      <AccountOnboarding
        initialAccountKind="carrier"
        initialStatus={onboardingStatus}
        onComplete={async () => {
          await refreshOnboarding();
          router.replace("/?mode=carrier&tab=signals");
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.canvas },
  back: { alignSelf: "center", width: "100%", maxWidth: 480, paddingHorizontal: space.lg, paddingVertical: space.md },
  backText: { color: palette.ink, fontFamily: type.label, fontSize: 15 },
});
