import { describe, expect, it } from "vitest";

import {
  calculateBountyRange,
  canTransitionDelivery,
  isPowerCarrierEligible,
} from "../src";

describe("delivery transitions", () => {
  it("allows the normal payment-to-acceptance path", () => {
    expect(canTransitionDelivery("payment_required", "accepted")).toBe(true);
  });

  it("does not allow completion before delivery confirmation", () => {
    expect(canTransitionDelivery("collected", "completed")).toBe(false);
  });
});

describe("bounty calculation", () => {
  it("increases the suggestion for cold-chain and urgent work", () => {
    const standard = calculateBountyRange({
      routeDistanceKm: 90,
      detourDistanceKm: 8,
      size: "medium",
      urgencyHours: 48,
      temperatureControlled: false,
    });
    const controlled = calculateBountyRange({
      routeDistanceKm: 90,
      detourDistanceKm: 8,
      size: "medium",
      urgencyHours: 6,
      temperatureControlled: true,
    });

    expect(controlled.suggestedAud).toBeGreaterThan(standard.suggestedAud);
    expect(standard.minimumAud).toBeLessThanOrEqual(standard.suggestedAud);
    expect(standard.maximumAud).toBeGreaterThan(standard.suggestedAud);
  });
});

describe("Power Carrier eligibility", () => {
  it("requires earned performance and recent activity", () => {
    expect(
      isPowerCarrierEligible(
        {
          completedDeliveries: 25,
          averageRating: 4.8,
          completionRate: 0.96,
          unresolvedSeriousDisputes: 0,
          lastCompletedAt: new Date("2026-07-01T00:00:00Z"),
        },
        new Date("2026-07-26T00:00:00Z"),
      ),
    ).toBe(true);
  });

  it("never treats no reviews as a perfect rating", () => {
    expect(
      isPowerCarrierEligible({
        completedDeliveries: 30,
        averageRating: null,
        completionRate: 1,
        unresolvedSeriousDisputes: 0,
        lastCompletedAt: new Date(),
      }),
    ).toBe(false);
  });
});

