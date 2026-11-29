import { z } from "zod";

export const DISTRIBUTION_MATERIALS = ["Standard DL", "A5", "Folded", "Envelope", "Magnet", "Booklet", "Double flyer"] as const;

export function isCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const coverageAreaSchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().trim().min(1, "Name each delivery area.").max(100),
  points: z.array(z.tuple([
    z.number().min(-180).max(180),
    z.number().min(-90).max(90),
  ])).min(3, "Add at least three map points.").max(500)
    .refine(points => new Set(points.map(point => point.join(","))).size >= 3, "Choose at least three different map points."),
});

export const distributionCampaignSchema = z.object({
  id: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_.-]+$/),
  name: z.string().trim().min(1, "Give your campaign a name.").max(160),
  areas: z.array(coverageAreaSchema).max(50)
    .refine(areas => new Set(areas.map(area => area.id)).size === areas.length, "Each area needs its own identifier."),
  houses: z.boolean(),
  units: z.boolean(),
  pickup: z.string().trim().max(500),
  date: z.string().max(10),
  material: z.enum(DISTRIBUTION_MATERIALS),
  notes: z.string().max(4000),
  status: z.enum(["draft", "planned"]),
  updatedAt: z.string().max(50),
  version: z.number().int().nonnegative().default(0),
}).superRefine((campaign, context) => {
  if (campaign.status !== "planned") return;
  const issue = !campaign.areas.length ? "Save at least one delivery area."
    : !campaign.houses && !campaign.units ? "Choose houses, units, or both."
    : !campaign.pickup ? "Add a pickup address."
    : !isCalendarDate(campaign.date) ? "Choose a valid collection date (YYYY-MM-DD)."
    : null;
  if (issue) context.addIssue({ code: "custom", message: issue });
});

export type CoverageArea = z.infer<typeof coverageAreaSchema>;
export type DistributionCampaign = z.infer<typeof distributionCampaignSchema>;

/** Keep valid legacy drafts available without deleting unreadable source data. */
export function parseDeviceCampaigns(raw: string | null) {
  const campaigns: DistributionCampaign[] = [];
  if (!raw) return { campaigns, invalidCount: 0 };
  let items: unknown;
  try { items = JSON.parse(raw); } catch { return { campaigns, invalidCount: 1 }; }
  if (!Array.isArray(items)) return { campaigns, invalidCount: 1 };
  let invalidCount = 0;
  for (const item of items) {
    const parsed = distributionCampaignSchema.safeParse(item);
    if (parsed.success) campaigns.push({ ...parsed.data, version: 0 });
    else invalidCount += 1;
  }
  return { campaigns, invalidCount };
}
