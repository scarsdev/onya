import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import {
  type StripeCheckoutSession,
  verifyStripeSignature,
} from "../_shared/stripe.ts";

interface StripeEvent {
  id: string;
  type: string;
  data: {
    object: StripeCheckoutSession | StripeSubscription;
  };
}

interface StripeSubscription {
  id: string;
  object: "subscription";
  customer: string;
  status: string;
  current_period_end?: number | null;
  cancel_at_period_end?: boolean;
  metadata?: Record<string, string> | null;
}

const paidSessionEvents = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
]);
const failedSessionEvents = new Map<string, "expired" | "failed">([
  ["checkout.session.async_payment_failed", "failed"],
  ["checkout.session.expired", "expired"],
]);

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!webhookSecret) {
      return jsonResponse({ error: "Stripe webhook is not configured" }, 503);
    }

    const rawBody = await request.text();
    const signature = request.headers.get("Stripe-Signature");
    if (
      !signature ||
      !(await verifyStripeSignature(rawBody, signature, webhookSecret))
    ) {
      return jsonResponse({ error: "Invalid Stripe signature" }, 400);
    }

    const event = JSON.parse(rawBody) as StripeEvent;
    const eventObject = event.data.object;

    if (
      eventObject.object === "subscription" &&
      event.type.startsWith("customer.subscription.")
    ) {
      const ownerId = eventObject.metadata?.business_owner_id;
      if (!ownerId) {
        return jsonResponse({ received: true, handled: false });
      }
      await callRpc(
        "sync_business_subscription",
        {
          p_business_owner_id: ownerId,
          p_cancel_at_period_end: eventObject.cancel_at_period_end ?? false,
          p_current_period_end: eventObject.current_period_end
            ? new Date(eventObject.current_period_end * 1000).toISOString()
            : null,
          p_status: event.type === "customer.subscription.deleted"
            ? "canceled"
            : eventObject.status,
          p_stripe_customer_id: eventObject.customer,
          p_stripe_subscription_id: eventObject.id,
        },
        { serviceRole: true },
      );
      return jsonResponse({ received: true, handled: true });
    }

    if (eventObject.object !== "checkout.session") {
      return jsonResponse({ received: true, handled: false });
    }

    const session = eventObject;
    if (
      event.type === "checkout.session.completed" &&
      session.mode === "subscription" &&
      session.customer &&
      session.subscription &&
      session.metadata?.business_owner_id
    ) {
      await callRpc(
        "sync_business_subscription",
        {
          p_business_owner_id: session.metadata.business_owner_id,
          p_cancel_at_period_end: false,
          p_current_period_end: null,
          p_status: session.payment_status === "unpaid" ? "past_due" : "active",
          p_stripe_customer_id: session.customer,
          p_stripe_subscription_id: session.subscription,
        },
        { serviceRole: true },
      );
      return jsonResponse({ received: true, handled: true });
    }

    const failedState = failedSessionEvents.get(event.type);
    if (failedState) {
      await callRpc(
        "record_stripe_checkout_failure",
        {
          p_attempt_state: failedState,
          p_event_id: event.id,
          p_event_type: event.type,
          p_provider_session_reference: session.id,
        },
        { serviceRole: true },
      );
      return jsonResponse({ received: true, handled: true });
    }

    if (!paidSessionEvents.has(event.type)) {
      return jsonResponse({ received: true, handled: false });
    }

    if (
      session.payment_status !== "paid" ||
      !session.payment_intent ||
      session.amount_total == null
    ) {
      return jsonResponse({ received: true, handled: false });
    }

    await callRpc(
      "finalise_stripe_checkout",
      {
        p_amount_cents: session.amount_total,
        p_event_id: event.id,
        p_event_type: event.type,
        p_payment_status: session.payment_status,
        p_provider_payment_reference: session.payment_intent,
        p_provider_session_reference: session.id,
      },
      { serviceRole: true },
    );

    return jsonResponse({ received: true, handled: true });
  } catch (error) {
    return jsonResponse({ error: errorMessage(error) }, 400);
  }
});
