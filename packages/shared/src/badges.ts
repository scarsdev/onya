import { z } from "zod";

export const powerCarrierInputSchema = z.object({
  completedDeliveries: z.number().int().nonnegative(),
  averageRating: z.number().min(0).max(5).nullable(),
  completionRate: z.number().min(0).max(1),
  unresolvedSeriousDisputes: z.number().int().nonnegative(),
  lastCompletedAt: z.date().nullable(),
});

export type PowerCarrierInput = z.infer<typeof powerCarrierInputSchema>;

export function isPowerCarrierEligible(
  rawInput: PowerCarrierInput,
  now = new Date(),
): boolean {
  const input = powerCarrierInputSchema.parse(rawInput);
  if (!input.lastCompletedAt || input.averageRating === null) return false;

  const recentThreshold = new Date(now);
  recentThreshold.setUTCDate(recentThreshold.getUTCDate() - 90);

  return (
    input.completedDeliveries >= 25 &&
    input.averageRating >= 4.7 &&
    input.completionRate >= 0.95 &&
    input.unresolvedSeriousDisputes === 0 &&
    input.lastCompletedAt >= recentThreshold
  );
}

