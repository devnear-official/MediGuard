import "server-only";
import { roleCan, type AdminCapability, type AppRole } from "@medibox/shared";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "./supabase/server";

export interface Staff {
  id: string;
  email: string;
  roles: AppRole[];
}

/** The signed-in staff member, or a redirect. Cached per request. */
export const getStaff = cache(async (): Promise<Staff> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", data.user.id);
  const list = (roles ?? []).map((r) => r.role);
  if (!list.length) redirect("/login?error=not_staff");
  return { id: data.user.id, email: data.user.email ?? "", roles: list };
});

/**
 * UI-level guard. The real enforcement is in Postgres (RLS + role functions); this only keeps
 * people from seeing pages that would fail anyway.
 */
export async function requireCapability(cap: AdminCapability): Promise<Staff> {
  const staff = await getStaff();
  if (!roleCan(staff.roles, cap)) redirect("/?error=forbidden");
  return staff;
}
