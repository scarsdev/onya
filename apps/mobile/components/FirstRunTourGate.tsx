import { useRouter } from "expo-router";
import type { PropsWithChildren } from "react";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { hasSeenProductTour, markProductTourSeen } from "../lib/productTour";
import { palette } from "../lib/theme";
import { ProductTour } from "./ProductTour";

export function FirstRunTourGate({
  children,
  userId,
}: PropsWithChildren<{ userId: string }>) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [showTour, setShowTour] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void hasSeenProductTour(userId)
      .then((seen) => {
        if (active) setShowTour(!seen);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={palette.brand} />
      </View>
    );
  }

  if (showTour) {
    return (
      <ProductTour
        onFinish={async ({ destination, path, skipped }) => {
          await markProductTourSeen(userId, path, skipped);
          setShowTour(false);
          if (destination !== "/") {
            requestAnimationFrame(() => router.replace(destination));
          }
        }}
      />
    );
  }

  return children;
}

const styles = StyleSheet.create({
  loading: {
    alignItems: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    justifyContent: "center",
  },
});
