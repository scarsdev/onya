import { requireSupabase } from "./supabase";

export type NotificationType =
  | "matching_trip"
  | "new_offer"
  | "offer_accepted"
  | "payment_required"
  | "collection_reminder"
  | "item_collected"
  | "carrier_approaching"
  | "delivery_completed"
  | "review_available"
  | "dispute_update"
  | "verification_update"
  | "payment_update"
  | "business_run_ready"
  | "delivery_message"
  | "stop_nearby"
  | "stop_late"
  | "delivery_reassigned"
  | "system";

export interface OnyaNotification {
  id: string;
  notification_type: NotificationType;
  title: string;
  body: string;
  request_id: string | null;
  action_path: string | null;
  read_at: string | null;
  created_at: string;
}

export async function listNotifications(): Promise<OnyaNotification[]> {
  const { data, error } = await requireSupabase()
    .from("notifications")
    .select(
      "id,notification_type,title,body,request_id,action_path,read_at,created_at",
    )
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as OnyaNotification[];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { count, error } = await requireSupabase()
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(notificationId: string) {
  const { error } = await requireSupabase().rpc("mark_notification_read", {
    p_notification_id: notificationId,
  });
  if (error) throw error;
}

export async function markAllNotificationsRead() {
  const { data, error } = await requireSupabase().rpc(
    "mark_all_notifications_read",
  );
  if (error) throw error;
  return Number(data ?? 0);
}
