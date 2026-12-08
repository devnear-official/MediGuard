import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { HttpError, requireEnv } from "./http.ts";

/**
 * A client that acts AS THE CALLER: every query is subject to RLS. Use this for all
 * reads/writes of user data so Edge Functions can never exceed the user's own access.
 */
export function userClient(req: Request): SupabaseClient {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) throw new HttpError(401, "unauthorized");
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Service-role client. Bypasses RLS — only for audited, narrowly-scoped operations. */
export function adminClient(): SupabaseClient {
  return createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireUser(sb: SupabaseClient): Promise<User> {
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw new HttpError(401, "unauthorized");
  const { data: profile } = await sb.from("profiles").select("status").eq("id", data.user.id).maybeSingle();
  if (profile?.status === "suspended") throw new HttpError(403, "account_suspended");
  return data.user;
}

/** Access level for a family member as seen by the caller (0 none … 4 owner). */
export async function memberAccess(sb: SupabaseClient, memberId: string): Promise<number> {
  const { data, error } = await sb.rpc("member_access_level", { p_member: memberId });
  if (error) throw new HttpError(500, "access_check_failed");
  return Number(data ?? 0);
}

export const RECORDS_BUCKET = "medical-records";
