import { summarizeAccountProgress, type AccountDelivery } from "@onya/shared";
import { requireSupabase } from "./supabase";

type AccountActivityRow = {
  request_id: string;
  my_role: "customer" | "carrier";
  delivery_state: string;
  pickup_verified: boolean;
  route_distance_meters: number | null;
  payment_state: string | null;
  payment_provider: string | null;
  amount_cents: number | null;
  customer_refund_cents: number | null;
  carrier_paid_cents: number | null;
};

/** Loaded only on Account, via a participant-scoped feed with no handoff secrets. */
export async function getMyAccountProgress(signal: AbortSignal) {
  const records: AccountDelivery[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const result = await requireSupabase().rpc("get_my_account_activity").order("request_id").range(offset, offset + pageSize - 1).abortSignal(signal);
    if (result.error) throw result.error;
    const page = (result.data ?? []) as AccountActivityRow[];
    records.push(...page.map((row): AccountDelivery => ({
      requestId: row.request_id, role: row.my_role, state: row.delivery_state,
      pickupVerified: row.pickup_verified, routeDistanceMeters: row.route_distance_meters,
      payment: row.payment_state ? {
        state: row.payment_state, provider: row.payment_provider ?? "",
        amountCents: row.amount_cents ?? 0, customerRefundCents: row.customer_refund_cents ?? 0,
        carrierPaidCents: row.carrier_paid_cents ?? 0,
      } : null,
    })));
    if (page.length < pageSize) break;
  }
  return summarizeAccountProgress(records);
}
