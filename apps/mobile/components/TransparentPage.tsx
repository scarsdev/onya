import type { PropsWithChildren } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { EdgeToEdgeSafeArea } from "./EdgeToEdgeSafeArea";
import { palette } from "../lib/theme";

type TransparentPageProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
}>;

export function TransparentPage({ children, style }: TransparentPageProps) {
  const insets = useSafeAreaInsets();

  return (
    <EdgeToEdgeSafeArea
      bottomColor={palette.surface}
      extendThroughBottom
      extendThroughTop
      topColor={palette.canvas}
    >
      <View
        style={[
          styles.content,
          { paddingTop: insets.top + 4 },
          style,
        ]}
      >
        {children}
      </View>
    </EdgeToEdgeSafeArea>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1 },
});
