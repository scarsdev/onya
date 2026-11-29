import { Platform } from "react-native";

import { requireSupabase } from "./supabase";

export type BusinessTeamRole = "owner" | "manager" | "dispatcher" | "viewer";

export interface BusinessTeamMember {
  user_id: string;
  full_name: string;
  email: string;
  role: BusinessTeamRole;
  created_at: string;
}

export interface BusinessWorkspace {
  business: {
    owner_id: string;
    trading_name: string;
    abn: string;
    my_role: BusinessTeamRole;
  };
  members: BusinessTeamMember[];
  subscription: {
    plan_code: "business_plus";
    status:
      | "inactive"
      | "checkout_pending"
      | "trialing"
      | "active"
      | "past_due"
      | "paused"
      | "cancelled"
      | "unpaid";
    current_period_end: string | null;
    cancel_at_period_end: boolean;
  };
}

interface BillingLink {
  url: string;
}

export async function getBusinessWorkspace() {
  const { data, error } = await requireSupabase().rpc(
    "get_my_business_workspace",
  );
  if (error) throw error;
  if (!data?.business?.owner_id) {
    throw new Error("No business workspace is connected to this account");
  }
  return data as BusinessWorkspace;
}

export async function addBusinessTeamMember(
  email: string,
  role: Exclude<BusinessTeamRole, "owner">,
) {
  const { data, error } = await requireSupabase().rpc(
    "add_business_team_member",
    { p_email: email.trim(), p_role: role },
  );
  if (error) throw error;
  return data as BusinessWorkspace;
}

export async function removeBusinessTeamMember(userId: string) {
  const { data, error } = await requireSupabase().rpc(
    "remove_business_team_member",
    { p_user_id: userId },
  );
  if (error) throw error;
  return data as BusinessWorkspace;
}

async function invokeBillingFunction(
  functionName: "stripe-business-checkout" | "stripe-business-portal",
) {
  const returnUrl =
    Platform.OS === "web" && typeof window !== "undefined"
      ? new URL("/business", window.location.origin).toString()
      : "onya://business";
  const { data, error } = await requireSupabase().functions.invoke<BillingLink>(
    functionName,
    { body: { return_url: returnUrl } },
  );
  if (error) throw error;
  if (!data?.url) throw new Error("Stripe did not return a secure billing link");
  return data.url;
}

export function startBusinessSubscription() {
  return invokeBillingFunction("stripe-business-checkout");
}

export function openBusinessBillingPortal() {
  return invokeBillingFunction("stripe-business-portal");
}
