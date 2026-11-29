import { assert, assertEquals, assertFalse } from "jsr:@std/assert@1";

import {
  accountLinkPayload,
  checkoutSessionParameters,
  connectedAccountQueryParameters,
  connectedAccountSummary,
  recipientAccountPayload,
  refundParameters,
  transferParameters,
  verifyStripeSignature,
} from "./stripe.ts";

Deno.test("connected account retrieval uses indexed v2 include parameters", () => {
  const parameters = connectedAccountQueryParameters();

  assertEquals(
    parameters.get("include[0]"),
    "configuration.recipient",
  );
  assertEquals(parameters.get("include[1]"), "identity");
  assertEquals(parameters.get("include[2]"), "requirements");
  assertFalse(parameters.has("include[]"));
});

Deno.test("checkout parameters keep amount and reconciliation metadata server-side", () => {
  const parameters = checkoutSessionParameters({
    amountCents: 8750,
    attemptId: "30000000-0000-0000-0000-000000000001",
    itemName: "Restaurant supply run",
    requestId: "20000000-0000-0000-0000-000000000001",
    returnBaseUrl: "http://192.168.1.20:8081",
  });

  assertEquals(parameters.get("mode"), "payment");
  assertEquals(
    parameters.get("line_items[0][price_data][unit_amount]"),
    "8750",
  );
  assertEquals(
    parameters.get("payment_intent_data[metadata][request_id]"),
    "20000000-0000-0000-0000-000000000001",
  );
  assert(
    parameters
      .get("success_url")
      ?.includes("session_id={CHECKOUT_SESSION_ID}"),
  );
  assert(
    parameters
      .get("success_url")
      ?.includes("/payment-return?request_id=20000000-0000-0000-0000-000000000001"),
  );
  assert(
    parameters
      .get("cancel_url")
      ?.includes("/payment-return?request_id=20000000-0000-0000-0000-000000000001"),
  );
  assertFalse(
    parameters
      .get("success_url")
      ?.includes("session_id=%7BCHECKOUT_SESSION_ID%7D"),
  );
});

Deno.test("Stripe webhook signature accepts current valid HMAC and rejects tampering", async () => {
  const payload = '{"id":"evt_test","type":"checkout.session.completed"}';
  const secret = "whsec_onya_test";
  const timestamp = 1_800_000_000;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${payload}`),
  );
  const signature = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  const header = `t=${timestamp},v1=${signature}`;

  assert(await verifyStripeSignature(payload, header, secret, timestamp));
  assertFalse(
    await verifyStripeSignature(`${payload} `, header, secret, timestamp),
  );
  assertFalse(
    await verifyStripeSignature(payload, header, secret, timestamp + 301),
  );
});

Deno.test("recipient account requests transfer capability with platform responsibility", () => {
  const payload = recipientAccountPayload({
    carrierId: "10000000-0000-0000-0000-000000000002",
    contactEmail: "carrier@example.com",
    displayName: "Jade Wilson",
  });

  assertEquals(payload.dashboard, "express");
  assertEquals(payload.identity.country, "au");
  assertEquals(
    payload.configuration.recipient.capabilities.stripe_balance
      .stripe_transfers.requested,
    true,
  );
  assertEquals(
    payload.defaults.responsibilities.losses_collector,
    "application",
  );
});

Deno.test("account link is recipient-only and returns to ONYA", () => {
  const payload = accountLinkPayload({
    accountId: "acct_onya_test",
    returnBaseUrl: "http://192.168.1.20:8081",
  });
  assertEquals(payload.use_case.type, "account_onboarding");
  assertEquals(
    payload.use_case.account_onboarding.configurations,
    ["recipient"],
  );
  assert(
    payload.use_case.account_onboarding.return_url.includes(
      "stripe_connect=return",
    ),
  );
});

Deno.test("connected account only enables payouts after capability activation", () => {
  const pending = connectedAccountSummary({
    id: "acct_onya_test",
    livemode: false,
    object: "v2.core.account",
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { status: "pending" },
          },
        },
      },
    },
    requirements: { entries: [{ id: "identity.document" }] },
  });
  const enabled = connectedAccountSummary({
    id: "acct_onya_test",
    livemode: false,
    object: "v2.core.account",
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            payouts: { status: "active" },
            stripe_transfers: { status: "active" },
          },
        },
      },
    },
    requirements: { entries: [] },
  });

  assertEquals(pending.onboardingState, "pending");
  assertFalse(pending.payoutsEnabled);
  assertEquals(enabled.onboardingState, "enabled");
  assert(enabled.payoutsEnabled);
});

Deno.test("carrier transfer is tied to source charge and request", () => {
  const parameters = transferParameters({
    amountCents: 7110,
    attemptId: "50000000-0000-0000-0000-000000000001",
    destinationAccountId: "acct_onya_test",
    requestId: "20000000-0000-0000-0000-000000000001",
    sourceChargeId: "ch_onya_test",
  });

  assertEquals(parameters.get("amount"), "7110");
  assertEquals(parameters.get("destination"), "acct_onya_test");
  assertEquals(parameters.get("source_transaction"), "ch_onya_test");
  assertEquals(
    parameters.get("transfer_group"),
    "onya_20000000-0000-0000-0000-000000000001",
  );
});

Deno.test("refund is tied to the payment intent and dispute resolution", () => {
  const parameters = refundParameters({
    amountCents: 3550,
    attemptId: "60000000-0000-0000-0000-000000000001",
    paymentIntentId: "pi_onya_test",
    requestId: "20000000-0000-0000-0000-000000000001",
  });

  assertEquals(parameters.get("amount"), "3550");
  assertEquals(parameters.get("payment_intent"), "pi_onya_test");
  assertEquals(parameters.get("reason"), "requested_by_customer");
  assertEquals(
    parameters.get("metadata[resolution_attempt_id]"),
    "60000000-0000-0000-0000-000000000001",
  );
});
