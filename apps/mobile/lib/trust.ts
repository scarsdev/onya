import { requireSupabase } from "./supabase";

export type CarrierBadge =
  | "power_carrier"
  | "verified_carrier"
  | "cold_chain_verified"
  | "50_deliveries"
  | "100_deliveries";

export interface CarrierTrustProfile {
  carrier_id: string;
  completed_deliveries: number;
  completion_rate: number;
  average_rating: number | null;
  review_count: number;
  last_completed_at: string | null;
  unresolved_serious_disputes: number;
  is_verified: boolean;
  is_power_carrier: boolean;
  earned_badges: CarrierBadge[];
}

export async function getMyCarrierTrustProfile(): Promise<CarrierTrustProfile> {
  const { data, error } = await requireSupabase().rpc(
    "get_my_carrier_trust_profile",
  );
  if (error) throw error;
  const profile = (data ?? [])[0] as CarrierTrustProfile | undefined;
  if (!profile) throw new Error("Carrier trust profile was not returned");
  return profile;
}

export const carrierBadgeLabels: Record<CarrierBadge, string> = {
  power_carrier: "POWER CARRIER",
  verified_carrier: "VERIFIED CARRIER",
  cold_chain_verified: "COLD-CHAIN VERIFIED",
  "50_deliveries": "50 DELIVERIES",
  "100_deliveries": "100 DELIVERIES",
};
