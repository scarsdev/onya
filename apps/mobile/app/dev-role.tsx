import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, SafeAreaView, StyleSheet, Text } from "react-native";

import { palette, type } from "../lib/theme";
import { useAuth } from "../providers/AuthProvider";

export default function DevelopmentRoleScreen() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const { signInDemoCarrier, signInDemoCustomer } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!__DEV__) {
      router.replace("/");
      return;
    }

    const signIn = role === "carrier" ? signInDemoCarrier : signInDemoCustomer;
    void signIn()
      .then(() => {
        router.replace({ pathname: "/", params: { mode: role } });
      })
      .catch((caught) => {
        setError(caught instanceof Error ? caught.message : "Demo sign-in failed");
      });
  }, [role, signInDemoCarrier, signInDemoCustomer]);

  return (
    <SafeAreaView style={styles.screen}>
      <ActivityIndicator color={palette.brand} />
      <Text style={styles.label}>
        {error ?? `Opening ${role === "carrier" ? "carrier" : "customer"} demo…`}
      </Text>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  label: {
    color: palette.ink,
    fontFamily: type.label,
    fontSize: 15,
    marginTop: 18,
  },
  screen: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
});
