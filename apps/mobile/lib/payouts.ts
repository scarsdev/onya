import { requireSupabase } from "./supabase";

export interface CarrierPayoutAccount {
  carrier_id: string;
  last_synced_at: string | null;
  livemode: boolean;
  onboarding_state: "enabled" | "pending" | "restricted";
  payouts_enabled: boolean;
  provider: "development" | "stripe";
  provider_account_reference: string;
  requirements_due: string[];
}

interface StripeConnectResult {
  accountId: string;
  onboardingState: "enabled" | "pending" | "restricted";
  payoutsEnabled: boolean;
  requirementsDue: string[];
  url?: string;
}

export async function getMyPayoutAccount() {
  const { data, error } = await requireSupabase()
    .from("carrier_payout_accounts")
    .select(
      "carrier_id,provider,provider_account_reference,onboarding_state,payouts_enabled,requirements_due,livemode,last_synced_at",
    )
    .maybeSingle();
  if (error) throw error;
  return data as CarrierPayoutAccount | null;
}

async function invokeStripeConnect(action: "create_link" | "sync") {
  const { data, error } = await requireSupabase().functions.invoke(
    "stripe-connect",
    { body: { action } },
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
  return data as StripeConnectResult;
}

export function startStripeConnectOnboarding() {
  return invokeStripeConnect("create_link");
}

export function syncStripeConnectAccount() {
  return invokeStripeConnect("sync");
}
