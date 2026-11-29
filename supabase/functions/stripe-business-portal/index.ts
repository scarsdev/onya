import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import { createBusinessBillingPortal } from "../_shared/stripe.ts";

interface BusinessPreparation {
  stripe_customer_id: string | null;
}

function requiredSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error("Stripe Billing test mode is not configured");
  }
  return key;
}

function allowedReturnUrl(value: unknown) {
  if (typeof value !== "string") throw new Error("Return URL is required");
  const url = new URL(value);
  const localNetwork = /^(localhost|127\.0\.0\.1|192\.168\.\d{1,3}\.\d{1,3})$/;
  if (
    !["onya:", "https:"].includes(url.protocol) &&
    !(url.protocol === "http:" && localNetwork.test(url.hostname))
  ) {
    throw new Error("Return URL is not allowed");
  }
  return url.toString();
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
    const body = (await request.json()) as { return_url?: string };
    const preparation = await callRpc<BusinessPreparation>(
      "prepare_business_subscription_checkout",
      {},
      { accessToken: authorization },
    );
    if (!preparation.stripe_customer_id) {
      return jsonResponse(
        { error: "Start Business Plus before opening billing settings" },
        409,
      );
    }
    const portal = await createBusinessBillingPortal(requiredSecretKey(), {
      customerId: preparation.stripe_customer_id,
      returnUrl: allowedReturnUrl(body.return_url),
    });
    return jsonResponse({ url: portal.url });
  } catch (error) {
    const message = errorMessage(error);
    return jsonResponse(
      { error: message },
      message.includes("not configured") ? 503 : 400,
    );
  }
});
