import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { CarrierHome } from "../components/CarrierHome";
import { CustomerHome } from "../components/CustomerHome";
import { getOwnRoles } from "../lib/marketplace";
import { palette } from "../lib/theme";

export default function HomeScreen() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [roles, setRoles] = useState<
    Array<"customer" | "carrier" | "administrator"> | null
  >(null);
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setRolesError(null);
      void getOwnRoles()
        .then((nextRoles) => {
          if (active) setRoles(nextRoles);
        })
        .catch(() => {
          if (active) {
            setRolesError(
              "We couldn't load your ONYA workspace. Check your connection and try again.",
            );
          }
        });
      return () => {
        active = false;
      };
    }, [refreshKey]),
  );

  if (!roles) {
    return (
      <SafeAreaView style={styles.loading}>
        {rolesError ? (
          <View accessibilityRole="alert" style={styles.errorCard}>
            <Text style={styles.errorTitle}>Workspace unavailable</Text>
            <Text style={styles.errorMessage}>{rolesError}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setRefreshKey((value) => value + 1)}
              style={styles.retryAction}
            >
              <Text style={styles.retryActionText}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          <ActivityIndicator color={palette.brand} size="large" />
        )}
      </SafeAreaView>
    );
  }

  const carrierMode = roles.includes("carrier") || (__DEV__ && mode === "carrier");

  return carrierMode && mode !== "customer" ? (
    <CarrierHome />
  ) : (
    <CustomerHome showCarrierMode={carrierMode} />
  );
}

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  errorCard: {
    alignItems: "center",
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: 24,
    borderWidth: 1,
    maxWidth: 360,
    padding: 28,
    width: "100%",
  },
  errorTitle: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    textAlign: "center",
  },
  errorMessage: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
    textAlign: "center",
  },
  retryAction: {
    backgroundColor: palette.ink,
    borderRadius: 999,
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  retryActionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 14,
  },
});
