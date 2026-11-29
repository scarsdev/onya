import { requireSupabase } from "./supabase";

export interface BusinessSupplier {
  id: string;
  name: string;
  town: string;
  postcode: string;
  address_line: string;
  contact_name: string;
  contact_phone: string;
  category_label: string;
}

export interface BusinessRunTemplate {
  id: string;
  supplier_id: string;
  name: string;
  destination_town: string;
  destination_postcode: string;
  destination_address_line: string;
  destination_contact_name: string;
  destination_contact_phone: string;
  item_name: string;
  item_description: string | null;
  quantity: number;
  quantity_unit: string;
  approximate_weight_kg: number;
  bounty_cents: number;
  temperature_controlled: boolean;
  active: boolean;
}

export interface BusinessRunSchedule {
  id: string;
  template_id: string;
  weekdays: number[];
  local_pickup_time: string;
  lead_time_hours: number;
  active: boolean;
}

export type BusinessRunInstanceStatus =
  | "manual"
  | "generating"
  | "draft_ready"
  | "reviewing"
  | "rescheduled"
  | "skipped"
  | "posted"
  | "carrier_selected"
  | "assigned"
  | "completed";

export interface BusinessRunInstance {
  id: string;
  template_id: string;
  schedule_id: string | null;
  request_id: string | null;
  source: "manual_repeat" | "schedule";
  scheduled_pickup_at: string | null;
  status: BusinessRunInstanceStatus;
  created_at: string;
}

export interface BusinessRunDashboard {
  suppliers: BusinessSupplier[];
  templates: BusinessRunTemplate[];
  schedules: BusinessRunSchedule[];
  instances: BusinessRunInstance[];
  runsCreated: number;
}

export async function getBusinessRunDashboard(): Promise<BusinessRunDashboard> {
  const supabase = requireSupabase();
  const [supplierResult, templateResult, scheduleResult, instanceResult] =
    await Promise.all([
      supabase
        .from("business_suppliers")
        .select(
          "id,name,town,postcode,address_line,contact_name,contact_phone,category_label",
        )
        .order("name"),
      supabase
        .from("business_run_templates")
        .select(
          "id,supplier_id,name,destination_town,destination_postcode,destination_address_line,destination_contact_name,destination_contact_phone,item_name,item_description,quantity,quantity_unit,approximate_weight_kg,bounty_cents,temperature_controlled,active",
        )
        .order("created_at"),
      supabase
        .from("business_run_schedules")
        .select(
          "id,template_id,weekdays,local_pickup_time,lead_time_hours,active",
        )
        .order("local_pickup_time"),
      supabase
        .from("business_run_instances")
        .select(
          "id,template_id,schedule_id,request_id,source,scheduled_pickup_at,status,created_at",
        )
        .order("scheduled_pickup_at", { ascending: true, nullsFirst: false })
        .limit(50),
    ]);

  const error =
    supplierResult.error ??
    templateResult.error ??
    scheduleResult.error ??
    instanceResult.error;
  if (error) throw error;

  return {
    suppliers: (supplierResult.data ?? []) as BusinessSupplier[],
    templates: (templateResult.data ?? []) as BusinessRunTemplate[],
    schedules: (scheduleResult.data ?? []) as BusinessRunSchedule[],
    instances: (instanceResult.data ?? []) as BusinessRunInstance[],
    runsCreated: instanceResult.data?.length ?? 0,
  };
}

export async function repeatBusinessRun(templateId: string): Promise<string> {
  const { data, error } = await requireSupabase().rpc("repeat_business_run", {
    p_template_id: templateId,
  });
  if (error) throw error;
  if (typeof data !== "string") {
    throw new Error("The repeated business run was not returned");
  }
  return data;
}

export async function setBusinessRunScheduleActive(
  scheduleId: string,
  active: boolean,
) {
  const { error } = await requireSupabase()
    .from("business_run_schedules")
    .update({ active })
    .eq("id", scheduleId);
  if (error) throw error;
}

export async function reviewScheduledBusinessRun(
  instanceId: string,
): Promise<string> {
  const { data, error } = await requireSupabase().rpc(
    "review_scheduled_business_run",
    { p_instance_id: instanceId },
  );
  if (error) throw error;
  if (typeof data !== "string") {
    throw new Error("The scheduled business run draft was not returned");
  }
  return data;
}

export async function rescheduleBusinessRun(
  instanceId: string,
  scheduledPickupAt: string,
) {
  const { error } = await requireSupabase().rpc("reschedule_business_run", {
    p_instance_id: instanceId,
    p_scheduled_pickup_at: scheduledPickupAt,
  });
  if (error) throw error;
}

export async function skipScheduledBusinessRun(instanceId: string) {
  const { error } = await requireSupabase().rpc("skip_scheduled_business_run", {
    p_instance_id: instanceId,
  });
  if (error) throw error;
}
