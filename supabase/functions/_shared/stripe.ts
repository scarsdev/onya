export const stripeApiVersion = "2026-02-25.clover";

export interface StripeCheckoutSession {
  id: string;
  object: "checkout.session";
  amount_total: number | null;
  customer?: string | null;
  expires_at: number;
  metadata?: Record<string, string> | null;
  mode?: "payment" | "setup" | "subscription";
  payment_intent: string | null;
  payment_status: "no_payment_required" | "paid" | "unpaid";
  status: "complete" | "expired" | "open" | null;
  subscription?: string | null;
  url: string | null;
}

interface StripeErrorResponse {
  error?: {
    code?: string;
    message?: string;
  };
}

export class StripeApiError extends Error {
  constructor(
    message: string,
    public readonly code = "stripe_api_error",
  ) {
    super(message);
    this.name = "StripeApiError";
  }
}

async function parseStripeResponse<T>(response: Response) {
  const payload = (await response.json()) as T & StripeErrorResponse;
  if (!response.ok) {
    throw new StripeApiError(
      payload.error?.message ?? `Stripe request failed (${response.status})`,
      payload.error?.code,
    );
  }
  return payload;
}

async function stripeRequest<T>(
  path: string,
  secretKey: string,
  options: {
    body?: URLSearchParams;
    idempotencyKey?: string;
    method?: "GET" | "POST";
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const response = await fetch(`https://api.stripe.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": stripeApiVersion,
      ...(options.body
        ? { "Content-Type": "application/x-www-form-urlencoded" }
        : {}),
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: options.body,
  });

  return parseStripeResponse<T>(response);
}

async function stripeJsonRequest<T>(
  path: string,
  secretKey: string,
  options: {
    body?: unknown;
    idempotencyKey?: string;
    method?: "GET" | "POST";
  } = {},
): Promise<T> {
  const response = await fetch(`https://api.stripe.com${path}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": stripeApiVersion,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.idempotencyKey
        ? { "Idempotency-Key": options.idempotencyKey }
        : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return parseStripeResponse<T>(response);
}

export function checkoutSessionParameters(input: {
  amountCents: number;
  attemptId: string;
  itemName: string;
  requestId: string;
  returnBaseUrl: string;
}) {
  const returnUrl = new URL(
    "/payment-return",
    input.returnBaseUrl,
  );
  returnUrl.searchParams.set("request_id", input.requestId);
  returnUrl.searchParams.set("payment", "success");
  returnUrl.searchParams.set("session_id", "{CHECKOUT_SESSION_ID}");
  const successUrl = returnUrl
    .toString()
    .replace(
      "session_id=%7BCHECKOUT_SESSION_ID%7D",
      "session_id={CHECKOUT_SESSION_ID}",
    );

  const cancelUrl = new URL(
    "/payment-return",
    input.returnBaseUrl,
  );
  cancelUrl.searchParams.set("request_id", input.requestId);
  cancelUrl.searchParams.set("payment", "cancelled");

  return new URLSearchParams({
    mode: "payment",
    success_url: successUrl,
    cancel_url: cancelUrl.toString(),
    client_reference_id: input.requestId,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "aud",
    "line_items[0][price_data][unit_amount]": String(input.amountCents),
    "line_items[0][price_data][product_data][name]":
      `ONYA protected payment · ${input.itemName}`.slice(0, 127),
    "metadata[request_id]": input.requestId,
    "metadata[checkout_attempt_id]": input.attemptId,
    "payment_intent_data[metadata][request_id]": input.requestId,
    "payment_intent_data[metadata][checkout_attempt_id]": input.attemptId,
    "payment_intent_data[transfer_group]": `onya_${input.requestId}`,
  });
}

export function createCheckoutSession(
  secretKey: string,
  input: {
    amountCents: number;
    attemptId: string;
    itemName: string;
    requestId: string;
    returnBaseUrl: string;
  },
) {
  return stripeRequest<StripeCheckoutSession>(
    "/v1/checkout/sessions",
    secretKey,
    {
      method: "POST",
      body: checkoutSessionParameters(input),
      idempotencyKey: `onya_checkout_${input.attemptId}`,
    },
  );
}

export function retrieveCheckoutSession(secretKey: string, sessionId: string) {
  if (!/^cs_(test_|live_)[A-Za-z0-9]+$/.test(sessionId)) {
    throw new Error("Invalid Stripe Checkout Session reference");
  }
  return stripeRequest<StripeCheckoutSession>(
    `/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    secretKey,
  );
}

export function createBusinessSubscriptionCheckout(
  secretKey: string,
  input: {
    businessName: string;
    businessOwnerId: string;
    customerEmail: string;
    existingCustomerId?: string | null;
    returnUrl: string;
  },
) {
  const successUrl = new URL(input.returnUrl);
  successUrl.searchParams.set("billing", "success");
  const cancelUrl = new URL(input.returnUrl);
  cancelUrl.searchParams.set("billing", "cancelled");
  const body = new URLSearchParams({
    mode: "subscription",
    success_url: successUrl.toString(),
    cancel_url: cancelUrl.toString(),
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "aud",
    "line_items[0][price_data][unit_amount]": "4900",
    "line_items[0][price_data][recurring][interval]": "month",
    "line_items[0][price_data][product_data][name]": "ONYA Business Plus",
    "line_items[0][price_data][product_data][description]":
      "Team dispatch, recurring-run automation and priority business support",
    "metadata[business_owner_id]": input.businessOwnerId,
    "metadata[business_name]": input.businessName.slice(0, 200),
    "subscription_data[metadata][business_owner_id]": input.businessOwnerId,
  });
  if (input.existingCustomerId) {
    body.set("customer", input.existingCustomerId);
  } else {
    body.set("customer_email", input.customerEmail);
  }

  return stripeRequest<StripeCheckoutSession>(
    "/v1/checkout/sessions",
    secretKey,
    {
      method: "POST",
      body,
      idempotencyKey: `onya_business_plus_${input.businessOwnerId}_${
        Math.floor(Date.now() / 60000)
      }`,
    },
  );
}

export function createBusinessBillingPortal(
  secretKey: string,
  input: { customerId: string; returnUrl: string },
) {
  return stripeRequest<{ id: string; url: string }>(
    "/v1/billing_portal/sessions",
    secretKey,
    {
      method: "POST",
      body: new URLSearchParams({
        customer: input.customerId,
        return_url: input.returnUrl,
      }),
    },
  );
}

export interface StripeConnectedAccount {
  id: string;
  object: "v2.core.account";
  livemode: boolean;
  requirements?: {
    entries?: Array<{
      id?: string;
      requirement?: string;
    }>;
  } | null;
  configuration?: {
    recipient?: {
      capabilities?: {
        stripe_balance?: {
          payouts?: { status?: string } | null;
          stripe_transfers?: { status?: string } | null;
        } | null;
      } | null;
    } | null;
  } | null;
}

export interface StripeAccountLink {
  account: string;
  expires_at: string;
  livemode: boolean;
  object: "v2.core.account_link";
  url: string;
}

export interface StripePaymentIntent {
  amount_received: number;
  currency: string;
  id: string;
  latest_charge: string | null;
  livemode: boolean;
  status: string;
}

export interface StripeTransfer {
  amount: number;
  currency: string;
  destination: string;
  id: string;
  livemode: boolean;
  source_transaction: string | null;
  transfer_group: string | null;
}

export interface StripeRefund {
  amount: number;
  currency: string;
  id: string;
  livemode: boolean;
  payment_intent: string | null;
  status: "canceled" | "failed" | "pending" | "requires_action" | "succeeded";
}

export function recipientAccountPayload(input: {
  carrierId: string;
  contactEmail: string;
  displayName: string;
}) {
  return {
    configuration: {
      recipient: {
        capabilities: {
          stripe_balance: {
            stripe_transfers: { requested: true },
          },
        },
      },
    },
    contact_email: input.contactEmail,
    dashboard: "express",
    defaults: {
      currency: "aud",
      locales: ["en-AU"],
      responsibilities: {
        fees_collector: "application",
        losses_collector: "application",
      },
    },
    display_name: input.displayName,
    identity: { country: "au" },
    include: [
      "configuration.recipient",
      "identity",
      "requirements",
    ],
    metadata: { onya_carrier_id: input.carrierId },
  };
}

export function createRecipientAccount(
  secretKey: string,
  input: {
    carrierId: string;
    contactEmail: string;
    displayName: string;
  },
) {
  return stripeJsonRequest<StripeConnectedAccount>(
    "/v2/core/accounts",
    secretKey,
    {
      body: recipientAccountPayload(input),
      idempotencyKey: `onya_connect_${input.carrierId}`,
      method: "POST",
    },
  );
}

export function retrieveConnectedAccount(
  secretKey: string,
  accountId: string,
) {
  if (!/^acct_[A-Za-z0-9]+$/.test(accountId)) {
    throw new Error("Invalid Stripe connected account reference");
  }
  const query = connectedAccountQueryParameters();
  return stripeJsonRequest<StripeConnectedAccount>(
    `/v2/core/accounts/${encodeURIComponent(accountId)}?${query}`,
    secretKey,
  );
}

export function connectedAccountQueryParameters() {
  const query = new URLSearchParams();
  [
    "configuration.recipient",
    "identity",
    "requirements",
  ].forEach((value, index) => query.set(`include[${index}]`, value));
  return query;
}

export function connectedAccountSummary(account: StripeConnectedAccount) {
  const balance = account.configuration?.recipient?.capabilities
    ?.stripe_balance;
  const transferStatus = balance?.stripe_transfers?.status ?? "pending";
  const payoutStatus = balance?.payouts?.status;
  const requirements = (account.requirements?.entries ?? []).map(
    (entry) => entry.id ?? entry.requirement ?? "additional_information",
  );
  const payoutsEnabled = transferStatus === "active" &&
    (!payoutStatus || payoutStatus === "active") &&
    requirements.length === 0;
  const restrictedStatuses = new Set([
    "disabled",
    "inactive",
    "rejected",
    "restricted",
  ]);

  return {
    livemode: account.livemode,
    onboardingState: payoutsEnabled
      ? "enabled"
      : restrictedStatuses.has(transferStatus) ||
          (payoutStatus ? restrictedStatuses.has(payoutStatus) : false)
      ? "restricted"
      : "pending",
    payoutsEnabled,
    requirements,
  } as const;
}

export function accountLinkPayload(input: {
  accountId: string;
  returnBaseUrl: string;
}) {
  const returnUrl = new URL("/", input.returnBaseUrl);
  returnUrl.searchParams.set("stripe_connect", "return");
  const refreshUrl = new URL("/", input.returnBaseUrl);
  refreshUrl.searchParams.set("stripe_connect", "refresh");

  return {
    account: input.accountId,
    use_case: {
      account_onboarding: {
        collection_options: {
          fields: "eventually_due",
          future_requirements: "include",
        },
        configurations: ["recipient"],
        refresh_url: refreshUrl.toString(),
        return_url: returnUrl.toString(),
      },
      type: "account_onboarding",
    },
  };
}

export function createRecipientAccountLink(
  secretKey: string,
  input: { accountId: string; returnBaseUrl: string },
) {
  return stripeJsonRequest<StripeAccountLink>(
    "/v2/core/account_links",
    secretKey,
    {
      body: accountLinkPayload(input),
      method: "POST",
    },
  );
}

export function retrievePaymentIntent(
  secretKey: string,
  paymentIntentId: string,
) {
  if (!/^pi_[A-Za-z0-9]+$/.test(paymentIntentId)) {
    throw new Error("Invalid Stripe PaymentIntent reference");
  }
  return stripeRequest<StripePaymentIntent>(
    `/v1/payment_intents/${encodeURIComponent(paymentIntentId)}`,
    secretKey,
  );
}

export function transferParameters(input: {
  amountCents: number;
  attemptId: string;
  destinationAccountId: string;
  requestId: string;
  sourceChargeId: string;
}) {
  return new URLSearchParams({
    amount: String(input.amountCents),
    currency: "aud",
    description: `ONYA carrier earning ${input.requestId.slice(0, 8)}`,
    destination: input.destinationAccountId,
    source_transaction: input.sourceChargeId,
    transfer_group: `onya_${input.requestId}`,
    "metadata[request_id]": input.requestId,
    "metadata[payout_attempt_id]": input.attemptId,
  });
}

export function createCarrierTransfer(
  secretKey: string,
  input: {
    amountCents: number;
    attemptId: string;
    destinationAccountId: string;
    requestId: string;
    sourceChargeId: string;
  },
) {
  return stripeRequest<StripeTransfer>("/v1/transfers", secretKey, {
    body: transferParameters(input),
    idempotencyKey: `onya_transfer_${input.attemptId}`,
    method: "POST",
  });
}

export function refundParameters(input: {
  amountCents: number;
  attemptId: string;
  paymentIntentId: string;
  requestId: string;
}) {
  return new URLSearchParams({
    amount: String(input.amountCents),
    payment_intent: input.paymentIntentId,
    reason: "requested_by_customer",
    "metadata[request_id]": input.requestId,
    "metadata[resolution_attempt_id]": input.attemptId,
  });
}

export function createPaymentRefund(
  secretKey: string,
  input: {
    amountCents: number;
    attemptId: string;
    paymentIntentId: string;
    requestId: string;
  },
) {
  return stripeRequest<StripeRefund>("/v1/refunds", secretKey, {
    body: refundParameters(input),
    idempotencyKey: `onya_refund_${input.attemptId}`,
    method: "POST",
  });
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function bytesToHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  const parts = signatureHeader.split(",").map((part) => part.split("=", 2));
  const timestamp = parts.find(([key]) => key === "t")?.[1];
  const signatures = parts
    .filter(([key]) => key === "v1")
    .map(([, value]) => value);

  if (!timestamp || signatures.length === 0) return false;
  const timestampSeconds = Number(timestamp);
  if (
    !Number.isFinite(timestampSeconds) ||
    Math.abs(nowSeconds - timestampSeconds) > 300
  ) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(webhookSecret),
    { hash: "SHA-256", name: "HMAC" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${rawBody}`),
  );
  const expected = bytesToHex(digest);
  return signatures.some((signature) => timingSafeEqual(signature, expected));
}
