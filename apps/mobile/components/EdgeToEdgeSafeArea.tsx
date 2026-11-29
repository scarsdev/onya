import { BlurView } from "expo-blur";
import type { PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";
import {
  SafeAreaView,
  type Edge,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

type EdgeToEdgeSafeAreaProps = PropsWithChildren<{
  blurTop?: boolean;
  bottomColor: string;
  extendThroughBottom?: boolean;
  extendThroughTop?: boolean;
  topColor: string;
}>;

export function EdgeToEdgeSafeArea({
  blurTop,
  bottomColor,
  children,
  extendThroughBottom = false,
  extendThroughTop = false,
  topColor,
}: EdgeToEdgeSafeAreaProps) {
  const insets = useSafeAreaInsets();
  // Authenticated screens receive one consistent glass status-bar treatment
  // from the root app shell. Keep this opt-in for public/auth surfaces only.
  const shouldBlurTop = blurTop ?? false;
  const edges: Edge[] = [
    ...(extendThroughTop ? [] : ["top" as const]),
    "left",
    "right",
    ...(extendThroughBottom ? [] : ["bottom" as const]),
  ];

  return (
    <View style={styles.screen}>
      <View
        pointerEvents="none"
        style={[styles.edgeBackdrop, styles.topBackdrop, { backgroundColor: topColor }]}
      />
      <View
        pointerEvents="none"
        style={[
          styles.edgeBackdrop,
          styles.bottomBackdrop,
          { backgroundColor: bottomColor },
        ]}
      />
      <SafeAreaView
        edges={edges}
        style={styles.safeArea}
      >
        {children}
      </SafeAreaView>
      {shouldBlurTop ? (
        <View
          pointerEvents="none"
          style={[styles.topBlur, { height: insets.top + 26 }]}
        >
          <BlurView
            intensity={34}
            style={[styles.blurLayer, { height: insets.top + 2 }]}
            tint="systemUltraThinMaterialDark"
          />
          <BlurView
            intensity={28}
            style={[
              styles.blurLayer,
              styles.blurFadeStrong,
              { top: Math.max(insets.top - 2, 0) },
            ]}
            tint="systemUltraThinMaterialDark"
          />
          <BlurView
            intensity={20}
            style={[
              styles.blurLayer,
              styles.blurFadeMedium,
              { top: insets.top + 7 },
            ]}
            tint="systemUltraThinMaterialDark"
          />
          <BlurView
            intensity={12}
            style={[
              styles.blurLayer,
              styles.blurFadeSoft,
              { top: insets.top + 16 },
            ]}
            tint="systemUltraThinMaterialDark"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: "#08090d", flex: 1 },
  edgeBackdrop: {
    alignSelf: "center",
    maxWidth: 480,
    position: "absolute",
    width: "100%",
  },
  topBackdrop: { height: 160, top: 0 },
  bottomBackdrop: { bottom: 0, height: 120 },
  safeArea: { flex: 1 },
  topBlur: {
    alignSelf: "center",
    left: 0,
    maxWidth: 480,
    overflow: "hidden",
    position: "absolute",
    right: 0,
    top: 0,
    zIndex: 50,
  },
  blurLayer: {
    left: 0,
    position: "absolute",
    right: 0,
    top: 0,
  },
  blurFadeStrong: { height: 11, opacity: 0.72 },
  blurFadeMedium: { height: 10, opacity: 0.42 },
  blurFadeSoft: { height: 10, opacity: 0.18 },
});
