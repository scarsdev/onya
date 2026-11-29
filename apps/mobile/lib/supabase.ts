import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { Platform } from "react-native";
import { isDemoAccessAllowed } from "@onya/shared";
import "react-native-url-polyfill/auto";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const demoAccessFlag = process.env.EXPO_PUBLIC_ENABLE_DEMO_ACCESS;

export const hasSupabaseConfiguration = Boolean(
  supabaseUrl && supabasePublishableKey,
);

export const demoAccessEnabled = isDemoAccessAllowed(
  __DEV__, process.env.EXPO_PUBLIC_APP_STAGE, demoAccessFlag,
);

export const supabase = hasSupabaseConfiguration
  ? createClient(supabaseUrl!, supabasePublishableKey!, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: Platform.OS === "web",
        persistSession: true,
        storage: Platform.OS === "web" ? undefined : AsyncStorage,
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(
      "Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.",
    );
  }

  return supabase;
}
