import AsyncStorage from "@react-native-async-storage/async-storage";

export type ProductTourPath = "business" | "carrier" | "customer";

const PRODUCT_TOUR_VERSION = 1;

function tourKey(userId: string) {
  return `onya:product-tour:v${PRODUCT_TOUR_VERSION}:${userId}`;
}

export async function hasSeenProductTour(userId: string) {
  return (await AsyncStorage.getItem(tourKey(userId))) != null;
}

export async function markProductTourSeen(
  userId: string,
  path: ProductTourPath | null,
  skipped: boolean,
) {
  await AsyncStorage.setItem(
    tourKey(userId),
    JSON.stringify({
      completedAt: new Date().toISOString(),
      path,
      skipped,
      version: PRODUCT_TOUR_VERSION,
    }),
  );
}
