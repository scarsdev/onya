import { z } from "zod";

export const deliveryStates = [
  "draft",
  "open",
  "offer_selected",
  "payment_required",
  "accepted",
  "ready_for_pickup",
  "collected",
  "in_transit",
  "arriving",
  "delivered_pending_confirmation",
  "completed",
  "cancelled",
  "disputed",
] as const;

export const deliveryStateSchema = z.enum(deliveryStates);
export type DeliveryState = z.infer<typeof deliveryStateSchema>;

const allowedTransitions = {
  draft: ["open", "cancelled"],
  open: ["offer_selected", "cancelled"],
  offer_selected: ["payment_required", "open", "cancelled"],
  payment_required: ["accepted", "open", "cancelled"],
  accepted: ["ready_for_pickup", "cancelled", "disputed"],
  ready_for_pickup: ["collected", "cancelled", "disputed"],
  collected: ["in_transit", "disputed"],
  in_transit: ["arriving", "delivered_pending_confirmation", "disputed"],
  arriving: ["delivered_pending_confirmation", "in_transit", "disputed"],
  delivered_pending_confirmation: ["completed", "disputed"],
  completed: [],
  cancelled: [],
  disputed: ["completed", "cancelled"],
} as const satisfies Record<DeliveryState, readonly DeliveryState[]>;

export function canTransitionDelivery(
  from: DeliveryState,
  to: DeliveryState,
): boolean {
  return (allowedTransitions[from] as readonly DeliveryState[]).includes(to);
}

export function assertDeliveryTransition(
  from: DeliveryState,
  to: DeliveryState,
): void {
  if (!canTransitionDelivery(from, to)) {
    throw new Error(`Invalid delivery transition: ${from} -> ${to}`);
  }
}

