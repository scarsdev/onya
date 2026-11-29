import { errorMessage, jsonResponse } from "../_shared/http.ts";
import { callRpc } from "../_shared/supabase-rest.ts";
import {
  createCarrierTransfer,
  createPaymentRefund,
  retrievePaymentIntent,
  StripeApiError,
} from "../_shared/stripe.ts";

interface ResolutionPreparation {
  attempt_id: string;
  attempt_state: "failed" | "finalised" | "pending" | "provider_succeeded";
  case_id: string;
  payment_id: string;
  request_id: string;
  resolution_type:
    | "carrier_payout"
    | "dismissed"
    | "full_refund"
    | "partial_refund";
  customer_refund_cents: number;
  carrier_payout_cents: number;
  provider_payment_reference: string;
  provider_account_reference: string | null;
  idempotency_key: string;
}

function requiredSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key?.startsWith("sk_test_")) {
    throw new Error(
      "Stripe dispute resolution test mode is not configured. Add an ONYA test secret key to the server environment.",
    );
  }
  return key;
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
      caseId?: string;
      customerRefundCents?: number;
      carrierPayoutCents?: number;
      note?: string;
      resolutionType?: ResolutionPreparation["resolution_type"];
    };
    if (!body.caseId || !body.note || !body.resolutionType) {
      return jsonResponse(
        { error: "caseId, note and resolutionType are required" },
        400,
      );
    }

    const preparations = await callRpc<ResolutionPreparation[]>(
      "prepare_stripe_dispute_resolution",
      {
        p_case_id: body.caseId,
        p_customer_refund_cents: body.customerRefundCents ?? 0,
        p_carrier_payout_cents: body.carrierPayoutCents ?? 0,
        p_resolution_note: body.note,
        p_resolution_type: body.resolutionType,
      },
      { accessToken: authorization },
    );
    const preparation = preparations[0];
    if (!preparation) {
      return jsonResponse({ error: "Stripe resolution was not prepared" }, 404);
    }
    if (preparation.attempt_state === "finalised") {
      return jsonResponse({ status: "finalised" });
    }

    const secretKey = requiredSecretKey();
    const paymentIntent = await retrievePaymentIntent(
      secretKey,
      preparation.provider_payment_reference,
    );
    if (
      paymentIntent.livemode ||
      paymentIntent.status !== "succeeded" ||
      paymentIntent.currency !== "aud" ||
      paymentIntent.amount_received <
        preparation.customer_refund_cents + preparation.carrier_payout_cents ||
      !paymentIntent.latest_charge
    ) {
      throw new Error(
        "Stripe payment is not eligible for this test-mode resolution",
      );
    }

    let transferId: string | null = null;
    if (preparation.carrier_payout_cents > 0) {
      if (!preparation.provider_account_reference) {
        throw new Error("Carrier Stripe payout account is not ready");
      }
      const transfer = await createCarrierTransfer(secretKey, {
        amountCents: preparation.carrier_payout_cents,
        attemptId: preparation.attempt_id,
        destinationAccountId: preparation.provider_account_reference,
        requestId: preparation.request_id,
        sourceChargeId: paymentIntent.latest_charge,
      });
      if (
        transfer.livemode ||
        transfer.amount !== preparation.carrier_payout_cents ||
        transfer.currency !== "aud" ||
        transfer.destination !== preparation.provider_account_reference ||
        transfer.source_transaction !== paymentIntent.latest_charge
      ) {
        throw new Error(
          "Stripe transfer confirmation did not match the resolution",
        );
      }
      transferId = transfer.id;
    }

    let refundId: string | null = null;
    if (preparation.customer_refund_cents > 0) {
      const refund = await createPaymentRefund(secretKey, {
        amountCents: preparation.customer_refund_cents,
        attemptId: preparation.attempt_id,
        paymentIntentId: preparation.provider_payment_reference,
        requestId: preparation.request_id,
      });
      if (
        refund.livemode ||
        refund.amount !== preparation.customer_refund_cents ||
        refund.currency !== "aud" ||
        refund.payment_intent !== preparation.provider_payment_reference ||
        refund.status !== "succeeded"
      ) {
        throw new Error(
          "Stripe refund has not completed and the local ledger was not changed",
        );
      }
      refundId = refund.id;
    }

    await callRpc(
      "record_stripe_dispute_provider_success",
      {
        p_attempt_id: preparation.attempt_id,
        p_provider_refund_reference: refundId,
        p_provider_transfer_reference: transferId,
      },
      { serviceRole: true },
    );

    let resolutionError: unknown;
    try {
      await callRpc(
        "resolve_dispute_case",
        {
          p_case_id: preparation.case_id,
          p_customer_refund_cents: preparation.customer_refund_cents,
          p_carrier_payout_cents: preparation.carrier_payout_cents,
          p_resolution_note: body.note,
          p_resolution_type: preparation.resolution_type,
        },
        { accessToken: authorization },
      );
    } catch (error) {
      resolutionError = error;
    }

    try {
      await callRpc(
        "finalise_stripe_dispute_resolution_attempt",
        { p_attempt_id: preparation.attempt_id },
        { serviceRole: true },
      );
    } catch (finaliseError) {
      throw resolutionError ?? finaliseError;
    }

    return jsonResponse({
      refundId,
      status: "finalised",
      transferId,
    });
  } catch (error) {
    const message = errorMessage(error);
    return jsonResponse(
      { error: message },
      message.includes("not configured")
        ? 503
        : error instanceof StripeApiError
        ? 502
        : 400,
    );
  }
});
