import { describe, expect, it } from "vitest";
import { summarizeAccountProgress, type AccountDelivery } from "./accountProgress";

const job = (overrides: Partial<AccountDelivery> = {}): AccountDelivery => ({
  requestId: "one", role: "carrier", state: "completed", pickupVerified: true,
  routeDistanceMeters: 12500,
  payment: { state: "released", provider: "stripe", amountCents: 5000, customerRefundCents: 0, carrierPaidCents: 4200 },
  ...overrides,
});

describe("account progress", () => {
  it("starts at zero without inventing distance or milestones", () => {
    expect(summarizeAccountProgress([])).toMatchObject({ earnedCents: 0, spentCents: 0, completed: 0, points: 0, routeKilometres: null, progress: 0, milestone: { name: "Getting started" } });
  });
  it("uses settled carrier payouts rather than the advertised job value", () => {
    const result = summarizeAccountProgress([job(), job({ requestId: "pending", state: "in_transit", payment: { state: "authorised", provider: "stripe", amountCents: 8000, carrierPaidCents: 0, customerRefundCents: 0 } })]);
    expect(result).toMatchObject({ earnedCents: 4200, completed: 1, delivered: 1, pickups: 2, routeKilometres: 12.5, knownRoutes: 1, points: 100 });
  });
  it("subtracts partial refunds and keeps authorised funds separate from spending", () => {
    const result = summarizeAccountProgress([
      job({ role: "customer", payment: { state: "partially_refunded", provider: "stripe", amountCents: 5000, customerRefundCents: 1500, carrierPaidCents: 2800 } }),
      job({ requestId: "held", role: "customer", state: "accepted", payment: { state: "authorised", provider: "stripe", amountCents: 2000, customerRefundCents: 0, carrierPaidCents: 0 } }),
      job({ requestId: "refund", role: "customer", state: "cancelled", payment: { state: "refunded", provider: "stripe", amountCents: 9000, customerRefundCents: 9000, carrierPaidCents: 0 } }),
    ]);
    expect(result).toMatchObject({ spentCents: 3500, protectedCents: 2000, earnedCents: 0, sent: 1, completed: 1, routeKilometres: null });
  });
  it("counts missing route data honestly and ignores invalid distances", () => {
    const result = summarizeAccountProgress([job(), job({ requestId: "unknown", routeDistanceMeters: null }), job({ requestId: "bad", routeDistanceMeters: -100 })]);
    expect(result).toMatchObject({ delivered: 3, knownRoutes: 1, routeKilometres: 12.5 });
  });
  it("deduplicates jobs and does not award points for cancelled or disputed jobs", () => {
    expect(summarizeAccountProgress([job(), job(), job({ requestId: "cancelled", state: "cancelled" }), job({ requestId: "disputed", state: "disputed" })])).toMatchObject({ completed: 1, points: 100 });
  });
  it("advances milestones at their exact boundary and labels development money", () => {
    const jobs = Array.from({ length: 5 }, (_, index) => job({ requestId: String(index) }));
    jobs[0]!.payment!.provider = "development";
    expect(summarizeAccountProgress(jobs)).toMatchObject({ demo: true, points: 500, milestone: { name: "Local helper" }, nextMilestone: { deliveries: 10 }, progress: 0 });
    expect(summarizeAccountProgress(Array.from({ length: 50 }, (_, index) => job({ requestId: String(index) })))).toMatchObject({ nextMilestone: null, progress: 1 });
  });
});
