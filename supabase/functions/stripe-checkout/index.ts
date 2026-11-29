import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import {
  createCheckoutSession,
  retrieveCheckoutSession,
  type StripeCheckoutSession,
} from "../_shared/stripe.ts";

interface CheckoutAttempt {
  amount_cents: number;
  attempt_id: string;
  attempt_state?: string;
  checkout_url: string | null;
  expires_at?: string;
  item_name?: string;
  provider_session_reference: string | null;
  request_id: string;
}

function requiredSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error(
      "Stripe test mode is not configured. Add a test secret key to the server environment.",
    );
  }
  return key;
}

function returnBaseUrl() {
  const configured = Deno.env.get("PAYMENT_RETURN_URL");
  if (!configured) {
    throw new Error("PAYMENT_RETURN_URL is not configured");
  }
  const parsed = new URL(configured);
  if (
    parsed.protocol !== "https:" &&
    !(
      parsed.protocol === "http:" &&
      /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})$/.test(
        parsed.hostname,
      )
    )
  ) {
    throw new Error(
      "PAYMENT_RETURN_URL must use HTTPS outside local development",
    );
  }
  return parsed.toString();
}

async function finalisePaidSession(
  session: StripeCheckoutSession,
  eventId: string,
) {
  if (
    session.payment_status !== "paid" ||
    !session.payment_intent ||
    session.amount_total == null
  ) {
    return false;
  }

  await callRpc(
    "finalise_stripe_checkout",
    {
      p_amount_cents: session.amount_total,
      p_event_id: eventId,
      p_event_type: "checkout.session.synchronised",
      p_payment_status: session.payment_status,
      p_provider_payment_reference: session.payment_intent,
      p_provider_session_reference: session.id,
    },
    { serviceRole: true },
  );
  return true;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    const secretKey = requiredSecretKey();
    const body = (await request.json()) as {
      action?: "create" | "sync";
      requestId?: string;
    };
    if (!body.requestId) {
      return jsonResponse({ error: "requestId is required" }, 400);
    }

    const functionName = body.action === "sync"
      ? "get_my_stripe_checkout"
      : "prepare_stripe_checkout";
    const attempts = await callRpc<CheckoutAttempt[]>(
      functionName,
      { p_request_id: body.requestId },
      { accessToken: authorization },
    );
    const attempt = attempts[0];
    if (!attempt) {
      return jsonResponse(
        { error: "Stripe checkout attempt was not found" },
        404,
      );
    }

    if (attempt.attempt_state === "paid") {
      return jsonResponse({ status: "paid" });
    }

    if (attempt.provider_session_reference) {
      const session = await retrieveCheckoutSession(
        secretKey,
        attempt.provider_session_reference,
      );
      const paid = await finalisePaidSession(
        session,
        `sync:${session.id}:${session.payment_intent ?? "pending"}`,
      );
      return jsonResponse({
        checkoutUrl: session.url,
        sessionId: session.id,
        status: paid ? "paid" : session.payment_status,
      });
    }

    if (body.action === "sync") {
      return jsonResponse({ status: "pending" });
    }

    const session = await createCheckoutSession(secretKey, {
      amountCents: attempt.amount_cents,
      attemptId: attempt.attempt_id,
      itemName: attempt.item_name ?? "Regional delivery",
      requestId: attempt.request_id,
      returnBaseUrl: returnBaseUrl(),
    });
    if (!session.url) throw new Error("Stripe did not return a Checkout URL");

    await callRpc<CheckoutAttempt>(
      "register_stripe_checkout_session",
      {
        p_attempt_id: attempt.attempt_id,
        p_checkout_url: session.url,
        p_expires_at: new Date(session.expires_at * 1000).toISOString(),
        p_provider_session_reference: session.id,
      },
      { accessToken: authorization },
    );

    return jsonResponse({
      checkoutUrl: session.url,
      sessionId: session.id,
      status: session.payment_status,
    });
  } catch (error) {
    const message = errorMessage(error);
    const status = message.includes("not configured") ? 503 : 400;
    return jsonResponse({ error: message }, status);
  }
});
