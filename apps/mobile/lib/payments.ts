import { requireSupabase } from "./supabase";

export const paymentProvider =
  process.env.EXPO_PUBLIC_PAYMENT_PROVIDER === "stripe"
    ? "stripe"
    : "development";

export interface StripeCheckoutResult {
  checkoutUrl?: string | null;
  sessionId?: string;
  status: "no_payment_required" | "paid" | "pending" | "unpaid";
}

async function invokeStripeCheckout(
  requestId: string,
  action: "create" | "sync",
) {
  const { data, error } = await requireSupabase().functions.invoke(
    "stripe-checkout",
    {
      body: { action, requestId },
    },
  );
  if (error) {
    const context = error.context as Response | undefined;
    const payload = await context?.json().catch(() => null);
    throw new Error(
      payload && typeof payload.error === "string"
        ? payload.error
        : error.message,
    );
  }
  return data as StripeCheckoutResult;
}

export function startStripeCheckout(requestId: string) {
  return invokeStripeCheckout(requestId, "create");
}

export function syncStripeCheckout(requestId: string) {
  return invokeStripeCheckout(requestId, "sync");
}
