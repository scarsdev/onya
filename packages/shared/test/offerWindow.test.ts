import { describe, expect, it } from "vitest";
import { getOfferWindow } from "../src";

const now = new Date("2026-09-22T20:00:00Z");
const window = {
  departureStart: "2026-09-23T00:00:00Z",
  expectedArrival: "2026-09-23T04:00:00Z",
  earliestPickup: "2026-09-22T22:00:00Z",
  deliveryDeadline: "2026-09-23T06:00:00Z",
};

describe("courier offer timing", () => {
  it("uses the selected journey instead of a hard-coded tomorrow", () => {
    expect(getOfferWindow(window, now)).toEqual({
      pickup: new Date(window.departureStart),
      delivery: new Date(window.expectedArrival),
    });
  });
  it("waits until the sender's pickup window opens", () => {
    expect(getOfferWindow({ ...window, earliestPickup: "2026-09-23T02:00:00Z" }, now)?.pickup.toISOString())
      .toBe("2026-09-23T02:00:00.000Z");
  });
  it("does not propose a pickup in the past", () => {
    expect(getOfferWindow(window, new Date("2026-09-23T01:00:00Z"))?.pickup.toISOString())
      .toBe("2026-09-23T01:00:00.000Z");
  });
  it("rejects a route arriving after the deadline", () => {
    expect(getOfferWindow({ ...window, deliveryDeadline: "2026-09-23T03:00:00Z" }, now)).toBeNull();
  });
  it("rejects a route finishing before pickup or already expired", () => {
    expect(getOfferWindow({ ...window, earliestPickup: window.expectedArrival }, now)).toBeNull();
    expect(getOfferWindow(window, new Date("2026-09-24T00:00:00Z"))).toBeNull();
  });
  it("rejects invalid timestamps and allows delivery at the deadline", () => {
    expect(getOfferWindow({ ...window, departureStart: "invalid" }, now)).toBeNull();
    expect(getOfferWindow({ ...window, deliveryDeadline: window.expectedArrival }, now)).not.toBeNull();
  });
});
