import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import {
  connectedAccountSummary,
  createRecipientAccount,
  createRecipientAccountLink,
  retrieveConnectedAccount,
} from "../_shared/stripe.ts";

interface ConnectPreparation {
  carrier_id: string;
  contact_email: string;
  display_name: string;
  onboarding_state: "enabled" | "pending" | "restricted";
  payouts_enabled: boolean;
  provider_account_reference: string | null;
}

function requiredSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error(
      "Stripe Connect test mode is not configured. Add an ONYA test secret key to the server environment.",
    );
  }
  return key;
}

function returnBaseUrl() {
  const configured = Deno.env.get("PAYMENT_RETURN_URL");
  if (!configured) throw new Error("PAYMENT_RETURN_URL is not configured");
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

    const body = (await request.json()) as {
      action?: "create_link" | "sync";
    };
    const secretKey = requiredSecretKey();
    const preparations = await callRpc<ConnectPreparation[]>(
      "prepare_stripe_connect_account",
      {},
      { accessToken: authorization },
    );
    const preparation = preparations[0];
    if (!preparation) {
      return jsonResponse({ error: "Carrier profile was not found" }, 404);
    }

    const account = preparation.provider_account_reference
      ? await retrieveConnectedAccount(
        secretKey,
        preparation.provider_account_reference,
      )
      : await createRecipientAccount(secretKey, {
        carrierId: preparation.carrier_id,
        contactEmail: preparation.contact_email,
        displayName: preparation.display_name,
      });
    const summary = connectedAccountSummary(account);

    await callRpc(
      "save_stripe_connect_account",
      {
        p_livemode: summary.livemode,
        p_onboarding_state: summary.onboardingState,
        p_payouts_enabled: summary.payoutsEnabled,
        p_provider_account_reference: account.id,
        p_requirements_due: summary.requirements,
      },
      { accessToken: authorization },
    );

    if (body.action === "sync" || summary.payoutsEnabled) {
      return jsonResponse({
        accountId: account.id,
        onboardingState: summary.onboardingState,
        payoutsEnabled: summary.payoutsEnabled,
        requirementsDue: summary.requirements,
      });
    }

    const accountLink = await createRecipientAccountLink(secretKey, {
      accountId: account.id,
      returnBaseUrl: returnBaseUrl(),
    });
    if (accountLink.livemode) {
      throw new Error("Live Stripe onboarding is not enabled for this MVP");
    }

    return jsonResponse({
      accountId: account.id,
      onboardingState: summary.onboardingState,
      payoutsEnabled: false,
      requirementsDue: summary.requirements,
      url: accountLink.url,
    });
  } catch (error) {
    const message = errorMessage(error);
    return jsonResponse(
      { error: message },
      message.includes("not configured") ? 503 : 400,
    );
  }
});
