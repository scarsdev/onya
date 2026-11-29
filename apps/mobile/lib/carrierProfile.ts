import { requireSupabase } from "./supabase";

export type CarrierFocus = "tradie" | "business" | "local" | "flexible";

export const CARRIER_FOCUS_OPTIONS: Array<{
  description: string;
  icon: string;
  label: string;
  value: CarrierFocus;
}> = [
  {
    description: "Hardware, tools, building materials and bulky loads.",
    icon: "construct-outline",
    label: "Tradie & bulky goods",
    value: "tradie",
  },
  {
    description: "Repeat work and scheduled runs for local businesses.",
    icon: "business-outline",
    label: "Business runs",
    value: "business",
  },
  {
    description: "Short local jobs that help people who cannot drive.",
    icon: "people-outline",
    label: "Local & community",
    value: "local",
  },
  {
    description: "Show me a useful mix of compatible jobs.",
    icon: "sparkles-outline",
    label: "Keep it flexible",
    value: "flexible",
  },
];

export const carrierFocusLabels: Record<CarrierFocus, string> = {
  tradie: "Tradie & bulky goods",
  business: "Business runs",
  local: "Local & community",
  flexible: "Keep it flexible",
};

export interface CarrierProfileSummary {
  carrier_id: string;
  focus_tags: CarrierFocus[];
}

export async function getMyCarrierProfile(): Promise<CarrierProfileSummary | null> {
  const { data, error } = await requireSupabase()
    .from("carrier_profiles")
    .select("carrier_id,focus_tags")
    .maybeSingle();
  if (error) throw error;
  return data as CarrierProfileSummary | null;
}

export async function saveMyCarrierFocuses(focuses: CarrierFocus[]) {
  const { data, error } = await requireSupabase().rpc(
    "update_my_carrier_focuses",
    { p_focus_tags: focuses },
  );
  if (error) throw error;
  return data as CarrierProfileSummary;
}
