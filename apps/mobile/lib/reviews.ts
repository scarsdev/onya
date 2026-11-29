import { requireSupabase } from "./supabase";

export type ReviewableDelivery = {
  request_id: string;
  my_role: "customer" | "carrier";
  counterpart_id: string;
  counterpart_name: string;
  pickup_town: string;
  destination_town: string;
  item_name: string | null;
  completed_at: string;
  my_review_id: string | null;
  my_review_state: "pending" | "published" | "hidden" | null;
  counterpart_has_review: boolean;
};

export type SubmittedReview = {
  id: string;
  publication_state: "pending" | "published" | "hidden";
};

export type CarrierReview = {
  id: string;
  overall_rating: number;
  body: string | null;
  tags: string[];
  published_at: string;
};

export async function listReviewableDeliveries() {
  const { data, error } = await requireSupabase().rpc(
    "list_reviewable_deliveries",
  );
  if (error) throw error;
  return (data ?? []) as ReviewableDelivery[];
}

export async function listMyCarrierReviews(): Promise<CarrierReview[]> {
  const supabase = requireSupabase();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) return [];
  const { data, error } = await supabase
    .from("reviews")
    .select("id,overall_rating,body,tags,published_at")
    .eq("reviewee_id", authData.user.id)
    .eq("subject_role", "carrier")
    .eq("publication_state", "published")
    .order("published_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as CarrierReview[];
}

export async function submitDeliveryReview(input: {
  requestId: string;
  rating: number;
  body: string;
  tags: string[];
}) {
  const { data, error } = await requireSupabase().rpc(
    "submit_delivery_review",
    {
      p_request_id: input.requestId,
      p_overall_rating: input.rating,
      p_body: input.body,
      p_tags: input.tags,
    },
  );
  if (error) throw error;
  return data as SubmittedReview;
}
