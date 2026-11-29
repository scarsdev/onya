import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";

import {
  addPushResponseListener,
  getLastPushActionPath,
  registerForPushNotifications,
} from "../lib/pushNotifications";
import { useAuth } from "../providers/AuthProvider";

export function PushLifecycle() {
  const router = useRouter();
  const { onboardingStatus, session } = useAuth();
  const handledInitialResponse = useRef(false);

  useEffect(() => {
    if (!session || !onboardingStatus?.completed) return;
    void registerForPushNotifications().catch((error) => {
      if (process.env.EXPO_PUBLIC_PUSH_ADAPTER === "expo") {
        console.error("Unable to register ONYA push notifications", error);
      }
    });
  }, [onboardingStatus?.completed, session]);

  useEffect(() => {
    const openAction = (actionPath: string) => {
      router.push(actionPath as never);
    };
    const subscription = addPushResponseListener(openAction);

    if (!handledInitialResponse.current) {
      handledInitialResponse.current = true;
      void getLastPushActionPath().then((actionPath) => {
        if (actionPath) openAction(actionPath);
      });
    }

    return () => subscription.remove();
  }, [router]);

  return null;
}
