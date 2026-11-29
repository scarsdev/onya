import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import {
  createCarrierTransfer,
  retrievePaymentIntent,
  StripeApiError,
} from "../_shared/stripe.ts";

interface PayoutPreparation {
  amount_cents: number;
  attempt_id: string;
  attempt_state: "failed" | "pending" | "succeeded";
  carrier_id: string;
  currency: "aud";
  idempotency_key: string;
  payment_id: string;
  provider_account_reference: string;
  provider_payment_reference: string;
  request_id: string;
}

function requiredSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error(
      "Stripe payout test mode is not configured. Add an ONYA test secret key to the server environment.",
    );
  }
  return key;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return jsonResponse({ ok: true });
  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  let preparation: PayoutPreparation | undefined;
  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse({ error: "Authentication required" }, 401);
    }

    const body = (await request.json()) as {
      note?: string;
      paymentId?: string;
    };
    if (!body.paymentId || !body.note) {
      return jsonResponse({ error: "paymentId and note are required" }, 400);
    }

    const secretKey = requiredSecretKey();
    const preparations = await callRpc<PayoutPreparation[]>(
      "prepare_stripe_payout_transfer",
      {
        p_note: body.note,
        p_payment_id: body.paymentId,
      },
      { accessToken: authorization },
    );
    preparation = preparations[0];
    if (!preparation) {
      return jsonResponse({ error: "Payout transfer was not prepared" }, 404);
    }
    if (preparation.attempt_state === "succeeded") {
      return jsonResponse({ status: "succeeded" });
    }

    const paymentIntent = await retrievePaymentIntent(
      secretKey,
      preparation.provider_payment_reference,
    );
    if (
      paymentIntent.livemode ||
      paymentIntent.status !== "succeeded" ||
      paymentIntent.currency !== preparation.currency ||
      paymentIntent.amount_received < preparation.amount_cents ||
      !paymentIntent.latest_charge
    ) {
      throw new Error(
        "Stripe payment is not eligible for a test-mode carrier transfer",
      );
    }

    const transfer = await createCarrierTransfer(secretKey, {
      amountCents: preparation.amount_cents,
      attemptId: preparation.attempt_id,
      destinationAccountId: preparation.provider_account_reference,
      requestId: preparation.request_id,
      sourceChargeId: paymentIntent.latest_charge,
    });
    if (
      transfer.livemode ||
      transfer.amount !== preparation.amount_cents ||
      transfer.currency !== preparation.currency ||
      transfer.destination !== preparation.provider_account_reference ||
      transfer.source_transaction !== paymentIntent.latest_charge
    ) {
      throw new Error("Stripe transfer confirmation did not match the payout");
    }

    await callRpc(
      "finalise_stripe_payout_transfer",
      {
        p_attempt_id: preparation.attempt_id,
        p_provider_charge_reference: paymentIntent.latest_charge,
        p_provider_transfer_reference: transfer.id,
      },
      { serviceRole: true },
    );

    return jsonResponse({
      status: "succeeded",
      transferId: transfer.id,
    });
  } catch (error) {
    if (preparation?.attempt_id) {
      await callRpc(
        "fail_stripe_payout_transfer",
        {
          p_attempt_id: preparation.attempt_id,
          p_error_code: error instanceof StripeApiError
            ? error.code
            : "validation_failed",
          p_error_message: errorMessage(error),
        },
        { serviceRole: true },
      ).catch(() => undefined);
    }
    const message = errorMessage(error);
    return jsonResponse(
      { error: message },
      message.includes("not configured") ? 503 : 400,
    );
  }
});
