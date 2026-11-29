import { z } from "zod";

export const bountyInputSchema = z.object({
  routeDistanceKm: z.number().nonnegative(),
  detourDistanceKm: z.number().nonnegative(),
  size: z.enum(["small", "medium", "large", "oversize"]),
  urgencyHours: z.number().positive(),
  temperatureControlled: z.boolean(),
});

export type BountyInput = z.infer<typeof bountyInputSchema>;

export interface BountyRange {
  minimumAud: number;
  suggestedAud: number;
  maximumAud: number;
}

const sizeLoading = {
  small: 0,
  medium: 10,
  large: 24,
  oversize: 55,
} as const;

function roundToFive(value: number): number {
  return Math.round(value / 5) * 5;
}

export function calculateBountyRange(rawInput: BountyInput): BountyRange {
  const input = bountyInputSchema.parse(rawInput);
  const base =
    15 +
    input.routeDistanceKm * 0.18 +
    input.detourDistanceKm * 1.15 +
    sizeLoading[input.size] +
    (input.temperatureControlled ? 25 : 0);
  const urgencyMultiplier =
    input.urgencyHours <= 6 ? 1.45 : input.urgencyHours <= 24 ? 1.2 : 1;
  const suggested = Math.max(20, roundToFive(base * urgencyMultiplier));

  return {
    minimumAud: Math.max(15, roundToFive(suggested * 0.8)),
    suggestedAud: suggested,
    maximumAud: roundToFive(suggested * 1.3),
  };
}

