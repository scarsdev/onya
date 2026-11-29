import type { DeliveryState } from "./deliveries";

export function deliveryNextStep(state: DeliveryState, role: "carrier" | "customer") {
  switch (state) {
    case "accepted": return role === "carrier" ? "Waiting for customer pickup readiness" : "Mark your item ready for pickup";
    case "ready_for_pickup": return role === "carrier" ? "Ready for pickup — verify collection" : "Ready — waiting for your carrier";
    case "collected": return role === "carrier" ? "Collected — start delivery" : "Collected by your carrier";
    case "in_transit": return "Delivery in progress";
    case "arriving": return role === "carrier" ? "Arriving — complete the handoff" : "Your carrier is arriving";
    case "delivered_pending_confirmation": return role === "carrier" ? "Waiting for delivery confirmation" : "Confirm your delivery";
    case "completed": return "Delivery completed";
    case "cancelled": return "Delivery cancelled";
    case "disputed": return "Delivery under review";
    case "payment_required": return "Payment required";
    default: return "View delivery details";
  }
}

export function isFreshLocation(timestamp: string | null | undefined, now = Date.now()) {
  if (!timestamp) return false;
  const age = now - Date.parse(timestamp);
  return Number.isFinite(age) && age >= 0 && age <= 5 * 60 * 1000;
}

export function locationAge(timestamp: string, now = Date.now()) {
  const age = now - Date.parse(timestamp);
  if (!Number.isFinite(age) || age < 0) return "Location time unavailable";
  const minutes = Math.floor(age / 60000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes} min ago`;
  if (minutes < 1440) return `Updated ${Math.floor(minutes / 60)} hours ago`;
  return `Last updated ${new Date(timestamp).toLocaleDateString("en-AU")}`;
}
