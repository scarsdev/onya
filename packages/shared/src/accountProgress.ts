/** Account milestones are based on completed jobs, never spending or GPS speed. */
export const ACCOUNT_MILESTONES = [
  { deliveries: 0, name: "Getting started" },
  { deliveries: 1, name: "First lift" },
  { deliveries: 5, name: "Local helper" },
  { deliveries: 10, name: "Community regular" },
  { deliveries: 25, name: "Local legend" },
  { deliveries: 50, name: "ONYA all-star" },
] as const;

export type AccountDelivery = {
  requestId: string;
  role: "customer" | "carrier";
  state: string;
  pickupVerified: boolean;
  routeDistanceMeters: number | null;
  payment: {
    state: string;
    provider: string;
    amountCents: number;
    customerRefundCents: number;
    carrierPaidCents: number;
  } | null;
};

export function summarizeAccountProgress(deliveries: AccountDelivery[]) {
  const unique = [...new Map(deliveries.map((delivery) => [delivery.requestId, delivery])).values()];
  let earnedCents = 0;
  let spentCents = 0;
  let protectedCents = 0;
  let pickups = 0;
  let sent = 0;
  let delivered = 0;
  let routeMeters = 0;
  let knownRoutes = 0;
  let demo = false;
  for (const delivery of unique) {
    if (delivery.pickupVerified) pickups += 1;
    if (delivery.state === "completed") {
      if (delivery.role === "customer") sent += 1;
      else {
        delivered += 1;
        if (delivery.routeDistanceMeters !== null && Number.isFinite(delivery.routeDistanceMeters) && delivery.routeDistanceMeters >= 0) {
          routeMeters += delivery.routeDistanceMeters;
          knownRoutes += 1;
        }
      }
    }
    const payment = delivery.payment;
    if (!payment) continue;
    demo ||= payment.provider === "development";
    const settled = payment.state === "released" || payment.state === "partially_refunded";
    if (delivery.role === "carrier" && settled) earnedCents += Math.max(0, payment.carrierPaidCents);
    if (delivery.role === "customer") {
      if (settled) spentCents += Math.max(0, payment.amountCents - payment.customerRefundCents);
      if (payment.state === "authorised") protectedCents += Math.max(0, payment.amountCents);
    }
  }
  const completed = sent + delivered;
  const milestone = [...ACCOUNT_MILESTONES].reverse().find((entry) => completed >= entry.deliveries)!;
  const nextMilestone = ACCOUNT_MILESTONES.find((entry) => completed < entry.deliveries) ?? null;
  const progress = nextMilestone
    ? (completed - milestone.deliveries) / (nextMilestone.deliveries - milestone.deliveries)
    : 1;
  return {
    earnedCents, spentCents, protectedCents, pickups, sent, delivered, completed,
    routeKilometres: knownRoutes ? routeMeters / 1000 : null,
    knownRoutes, demo, milestone, nextMilestone, progress, points: completed * 100,
  };
}

export type AccountProgress = ReturnType<typeof summarizeAccountProgress>;
