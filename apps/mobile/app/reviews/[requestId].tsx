import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { TransparentPage } from "../../components/TransparentPage";
import {
  listReviewableDeliveries,
  submitDeliveryReview,
} from "../../lib/reviews";
import type { ReviewableDelivery } from "../../lib/reviews";
import { palette, radius, shadow, space, type, typeSize } from "../../lib/theme";

const carrierTags = [
  "On time",
  "Great communication",
  "Handled carefully",
  "Professional",
  "Would book again",
];

const customerTags = [
  "Ready at pickup",
  "Clear instructions",
  "Item as described",
  "Easy handoff",
  "Would carry again",
];

export default function DeliveryReviewScreen() {
  const router = useRouter();
  const { requestId } = useLocalSearchParams<{ requestId: string }>();
  const [delivery, setDelivery] = useState<ReviewableDelivery | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [submittedState, setSubmittedState] = useState<
    "pending" | "published" | "hidden" | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading(true);
      void listReviewableDeliveries()
        .then((deliveries) => {
          if (!active) return;
          setDelivery(
            deliveries.find((item) => item.request_id === requestId) ?? null,
          );
          setLoading(false);
        })
        .catch((caught) => {
          if (!active) return;
          setError(
            caught instanceof Error ? caught.message : "Could not load delivery",
          );
          setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [requestId]),
  );

  const availableTags = useMemo(
    () => delivery?.my_role === "customer" ? carrierTags : customerTags,
    [delivery?.my_role],
  );

  function toggleTag(tag: string) {
    setSelectedTags((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : current.length < 5
          ? [...current, tag]
          : current,
    );
  }

  async function submit() {
    if (!delivery || rating === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const review = await submitDeliveryReview({
        requestId: delivery.request_id,
        rating,
        body,
        tags: selectedTags,
      });
      setSubmittedState(review.publication_state);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save review");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <TransparentPage style={styles.safeArea}>
        <View style={styles.loading}>
          <ActivityIndicator color={palette.brand} />
        </View>
      </TransparentPage>
    );
  }

  if (!delivery) {
    return (
      <TransparentPage style={styles.safeArea}>
        <View style={styles.loading}>
          <Text style={styles.title}>Review unavailable</Text>
          <Text style={styles.supporting}>
            Reviews unlock after a delivery is completed.
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.secondaryAction}
            onPress={() => router.replace("/")}
          >
            <Text style={styles.secondaryActionText}>Return home</Text>
          </Pressable>
        </View>
      </TransparentPage>
    );
  }

  if (delivery.my_review_id || submittedState) {
    const isPublished =
      submittedState === "published" ||
      delivery.my_review_state === "published";
    return (
      <TransparentPage style={styles.safeArea}>
        <View style={styles.confirmation}>
          <View style={styles.confirmationMark}>
            <Ionicons color={palette.brand} name="checkmark-outline" size={36} />
          </View>
          <Text style={styles.title}>Review saved</Text>
          <Text style={styles.supporting}>
            {isPublished
              ? "Both reviews are now published."
              : `Your review stays private until ${delivery.counterpart_name} submits theirs.`}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.primaryAction}
            onPress={() => router.replace("/")}
          >
            <Text style={styles.primaryActionText}>Back to ONYA</Text>
          </Pressable>
        </View>
      </TransparentPage>
    );
  }

  return (
    <TransparentPage style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.page}>
        <Pressable
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => router.back()}
          style={styles.backAction}
        >
          <Ionicons color={palette.brand} name="arrow-back-outline" size={22} />
          <Text style={styles.backActionText}>Back</Text>
        </Pressable>

        <Text style={styles.kicker}>Completed delivery</Text>
        <Text style={styles.title}>How was it with {delivery.counterpart_name}?</Text>
        <Text style={styles.supporting}>
          Your feedback helps the regional community choose with confidence.
        </Text>

        <View style={styles.deliverySummary}>
          <Text style={styles.itemName}>
            {delivery.item_name ?? "Delivery"}
          </Text>
          <Text style={styles.route}>
            {delivery.pickup_town} → {delivery.destination_town}
          </Text>
        </View>

        <Text style={styles.fieldTitle}>Your rating</Text>
        <View accessibilityLabel="Rating" style={styles.stars}>
          {[1, 2, 3, 4, 5].map((value) => (
            <Pressable
              accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`}
              accessibilityRole="button"
              key={value}
              onPress={() => setRating(value)}
              style={styles.starButton}
            >
              <Ionicons
                color={value <= rating ? palette.coral : palette.outline}
                name={value <= rating ? "star" : "star-outline"}
                size={36}
              />
            </Pressable>
          ))}
        </View>

        <Text style={styles.fieldTitle}>What stood out?</Text>
        <View style={styles.tags}>
          {availableTags.map((tag) => {
            const selected = selectedTags.includes(tag);
            return (
              <Pressable
                accessibilityRole="button"
                key={tag}
                onPress={() => toggleTag(tag)}
                style={[styles.tag, selected ? styles.tagSelected : null]}
              >
                <Text
                  style={[
                    styles.tagText,
                    selected ? styles.tagTextSelected : null,
                  ]}
                >
                  {tag}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.fieldTitle}>Add a note</Text>
        <TextInput
          accessibilityLabel="Review note"
          maxLength={1000}
          multiline
          onChangeText={setBody}
          placeholder="Share something useful for the next person…"
          placeholderTextColor={palette.subtle}
          style={styles.textArea}
          textAlignVertical="top"
          value={body}
        />

        <View style={styles.blindReviewNote}>
          <Text style={styles.blindReviewTitle}>Fair for both sides</Text>
          <Text style={styles.blindReviewText}>
            Neither person sees the other review until both have submitted.
          </Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Pressable
          accessibilityRole="button"
          disabled={rating === 0 || submitting}
          onPress={() => void submit()}
          style={[
            styles.primaryAction,
            rating === 0 || submitting ? styles.primaryActionDisabled : null,
          ]}
        >
          {submitting ? (
            <ActivityIndicator color={palette.white} />
          ) : (
            <Text style={styles.primaryActionText}>Submit private review</Text>
          )}
        </Pressable>
      </ScrollView>
    </TransparentPage>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: palette.canvas, flex: 1 },
  loading: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: space.xxl,
  },
  confirmation: {
    alignItems: "center",
    flex: 1,
    justifyContent: "center",
    padding: space.xxl,
  },
  confirmationMark: {
    alignItems: "center",
    backgroundColor: palette.brandSoft,
    borderColor: palette.brand,
    borderWidth: 1,
    height: 64,
    justifyContent: "center",
    marginBottom: space.xl,
    width: 64,
    borderRadius: radius.pill,
  },
  page: {
    alignSelf: "center",
    maxWidth: 560,
    paddingBottom: 48,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    width: "100%",
  },
  backAction: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    minHeight: 44,
    paddingRight: space.md,
  },
  backActionText: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 14,
  },
  kicker: {
    color: palette.brand,
    fontFamily: type.label,
    fontSize: 13,
    marginTop: space.lg,
  },
  title: {
    color: palette.ink,
    fontFamily: type.display,
    fontSize: typeSize.heading,
    letterSpacing: -0.5,
    lineHeight: 42,
    marginTop: space.sm,
    textAlign: "center",
  },
  supporting: {
    color: palette.muted,
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    lineHeight: 24,
    marginTop: space.md,
    maxWidth: 430,
    textAlign: "center",
  },
  deliverySummary: {
    backgroundColor: palette.surface,
    borderRadius: radius.large,
    marginTop: space.xxl,
    padding: space.xl,
    ...shadow.card,
  },
  itemName: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 23,
  },
  route: {
    color: palette.muted,
    fontFamily: type.label,
    fontSize: 14,
    marginTop: space.sm,
  },
  fieldTitle: {
    color: palette.ink,
    fontFamily: type.strong,
    fontSize: 18,
    marginTop: space.xxl,
  },
  stars: { flexDirection: "row", gap: space.sm, marginTop: space.sm },
  starButton: {
    alignItems: "center",
    height: 48,
    justifyContent: "center",
    width: 48,
  },
  tags: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
    marginTop: space.md,
  },
  tag: {
    borderColor: palette.outline,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: space.lg,
  },
  tagSelected: { backgroundColor: palette.brand, borderColor: palette.brand },
  tagText: {
    color: palette.muted,
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  tagTextSelected: { color: palette.white },
  textArea: {
    backgroundColor: palette.surface,
    borderColor: palette.outline,
    borderRadius: radius.large,
    borderWidth: 1,
    color: palette.ink,
    fontSize: 16,
    lineHeight: 23,
    marginTop: space.md,
    minHeight: 120,
    padding: space.lg,
  },
  blindReviewNote: {
    backgroundColor: palette.brandSoft,
    borderRadius: radius.large,
    marginTop: space.xl,
    padding: space.lg,
  },
  blindReviewTitle: {
    color: palette.brandDark,
    fontFamily: type.strong,
    fontSize: 16,
  },
  blindReviewText: {
    color: palette.muted,
    fontSize: 14,
    lineHeight: 20,
    marginTop: space.xs,
  },
  primaryAction: {
    alignItems: "center",
    backgroundColor: palette.accent,
    borderRadius: radius.pill,
    justifyContent: "center",
    marginTop: space.xl,
    minHeight: 52,
    paddingHorizontal: space.xl,
  },
  primaryActionDisabled: { opacity: 0.45 },
  primaryActionText: {
    color: palette.white,
    fontFamily: type.strong,
    fontSize: 16,
  },
  secondaryAction: {
    alignItems: "center",
    borderColor: palette.brand,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: "center",
    marginTop: space.xl,
    minHeight: 48,
    paddingHorizontal: space.xl,
  },
  secondaryActionText: {
    color: palette.brand,
    fontFamily: "Inter_700Bold",
    fontSize: 16,
  },
  error: { color: palette.danger, fontSize: 14, marginTop: space.lg },
});
