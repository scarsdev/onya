/** Propose only times that fit both the courier's journey and the sender's window. */
export function getOfferWindow(
  input: {
    departureStart: string;
    expectedArrival: string;
    earliestPickup: string;
    deliveryDeadline: string;
  },
  now = new Date(),
): { pickup: Date; delivery: Date } | null {
  const departure = Date.parse(input.departureStart);
  const arrival = Date.parse(input.expectedArrival);
  const earliest = Date.parse(input.earliestPickup);
  const deadline = Date.parse(input.deliveryDeadline);
  if (![departure, arrival, earliest, deadline, now.getTime()].every(Number.isFinite)) return null;
  const pickup = Math.max(departure, earliest, now.getTime());
  if (arrival <= pickup || arrival > deadline) return null;
  return { pickup: new Date(pickup), delivery: new Date(arrival) };
}
