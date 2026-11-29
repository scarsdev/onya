import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import { Linking, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";

import { palette, space } from "../lib/theme";

export default function PaymentReturnScreen() {
  const { payment, request_id: requestId } = useLocalSearchParams<{
    payment?: "cancelled" | "success";
    request_id?: string;
  }>();
  const paid = payment === "success";
  const appUrl = requestId
    ? `onya://requests/${requestId}/published?payment=${paid ? "success" : "cancelled"}`
    : "onya://";

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.page}>
        <View style={[styles.signal, paid ? styles.successSignal : styles.cancelSignal]}>
          <Ionicons
            color={paid ? palette.success : palette.danger}
            name={paid ? "checkmark-circle-outline" : "close-circle-outline"}
            size={48}
          />
          <Text style={styles.eyebrow}>ONYA PROTECTED PAYMENT</Text>
          <Text style={styles.title}>
            {paid ? "PAYMENT SUCCESSFUL" : "CHECKOUT CANCELLED"}
          </Text>
        </View>

        <View style={styles.copyPanel}>
          <Text style={styles.body}>
            {paid
              ? "Your payment is protected and the delivery workspace is ready."
              : "Nothing was charged. Your selected carrier is still waiting."}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void Linking.openURL(appUrl)}
            style={styles.action}
          >
            <Text style={styles.actionText}>
              {paid ? "RETURN TO ONYA" : "RETURN TO DELIVERY"}
            </Text>
            <Ionicons color={palette.white} name="arrow-forward-outline" size={25} />
          </Pressable>
          <Text style={styles.help}>
            If ONYA does not open automatically, tap the button above.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: palette.canvas,
    flex: 1,
  },
  page: {
    alignSelf: "center",
    backgroundColor: palette.canvas,
    flex: 1,
    maxWidth: 560,
    width: "100%",
  },
  signal: {
    alignItems: "center",
    minHeight: 300,
    padding: space.xl,
    paddingTop: 72,
  },
  successSignal: {
    backgroundColor: palette.canvas,
  },
  cancelSignal: {
    backgroundColor: palette.canvas,
  },
  eyebrow: {
    color: palette.brand,
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    letterSpacing: 2,
    marginTop: space.xl,
  },
  title: {
    color: palette.ink,
    fontFamily: "Inter_700Bold",
    fontSize: 38,
    lineHeight: 44,
    marginTop: 12,
    maxWidth: 420,
    textAlign: "center",
  },
  copyPanel: {
    backgroundColor: palette.white,
    borderRadius: 24,
    margin: space.lg,
    padding: space.lg,
  },
  body: {
    color: palette.black,
    fontFamily: "Inter_700Bold",
    fontSize: 20,
    lineHeight: 29,
  },
  action: {
    alignItems: "center",
    backgroundColor: palette.brand,
    borderRadius: 999,
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: space.xl,
    minHeight: 64,
    paddingHorizontal: space.lg,
  },
  actionText: {
    color: palette.white,
    fontFamily: "Inter_700Bold",
    fontSize: 17,
    letterSpacing: 1,
  },
  help: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    lineHeight: 19,
    marginTop: space.md,
  },
});
