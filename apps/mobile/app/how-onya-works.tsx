import { useRouter } from "expo-router";

import { ProductTour } from "../components/ProductTour";
import { markProductTourSeen } from "../lib/productTour";
import { useAuth } from "../providers/AuthProvider";

export default function HowOnyaWorksScreen() {
  const router = useRouter();
  const { session } = useAuth();

  return (
    <ProductTour
      onFinish={async ({ destination, path, skipped }) => {
        if (session?.user.id) {
          await markProductTourSeen(session.user.id, path, skipped);
        }
        router.replace(destination);
      }}
    />
  );
}
