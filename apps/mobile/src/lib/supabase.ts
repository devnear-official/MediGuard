import "react-native-get-random-values";
import type { Database } from "@medibox/shared/types";
import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";
import { LargeSecureStore } from "./secure-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** True when the app was built without Supabase credentials (shows a setup screen instead of crashing). */
export const isSupabaseConfigured = Boolean(url && anonKey);

export const supabase = createClient<Database>(url ?? "http://localhost:54321", anonKey ?? "missing-anon-key", {
  auth: {
    storage: Platform.OS === "web" ? undefined : new LargeSecureStore(),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: "pkce",
  },
  global: { headers: { "x-client-info": "medibox-mobile" } },
});

// Only refresh tokens while the app is in the foreground (saves battery and data).
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

/** Calls an Edge Function and maps its JSON error body into an Error with a `code`. */
export async function invokeFunction<T>(name: string, body?: unknown, method: "POST" | "GET" = "POST"): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>(name, { body: body as Record<string, unknown>, method });
  if (error) {
    let code = "generic";
    let status: number | undefined;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      status = ctx.status;
      try {
        const payload = await ctx.json();
        code = payload?.error ?? code;
      } catch {
        /* non-JSON */
      }
    } else if (error.name === "FunctionsFetchError") {
      code = "network";
    }
    throw Object.assign(new Error(code), { code, status });
  }
  return data as T;
}
