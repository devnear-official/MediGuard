import { APP_ROLES, roleCan, type AppRole } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { SubmitButton } from "@/components/forms";
import { Badge, fmtDate, PageHeader, Pagination, SearchBox, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const PAGE = 50;

async function setStatus(fd: FormData) {
  "use server";
  await requireCapability("manageUsers");
  const supabase = await createClient();
  await supabase.rpc("admin_set_user_status", {
    p_user: String(fd.get("user")), p_status: fd.get("status") === "suspended" ? "suspended" : "active", p_reason: String(fd.get("reason") ?? "") || undefined,
  });
  revalidatePath("/users");
}

async function grantRole(fd: FormData) {
  "use server";
  const staff = await requireCapability("manageRoles");
  const role = String(fd.get("role")) as AppRole;
  if (!APP_ROLES.includes(role)) return;
  const supabase = await createClient();
  await supabase.from("user_roles").insert({ user_id: String(fd.get("user")), role, granted_by: staff.id });
  revalidatePath("/users");
}

async function revokeRole(fd: FormData) {
  "use server";
  await requireCapability("manageRoles");
  const supabase = await createClient();
  await supabase.from("user_roles").delete().eq("user_id", String(fd.get("user"))).eq("role", String(fd.get("role")) as AppRole);
  revalidatePath("/users");
}

export default async function Users({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const staff = await requireCapability("viewUsers");
  const { q, page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_list_users", { p_search: q || undefined, p_limit: PAGE + 1, p_offset: (page - 1) * PAGE });
  const rows = (data ?? []).slice(0, PAGE);
  const canManage = roleCan(staff.roles, "manageUsers");
  const canRoles = roleCan(staff.roles, "manageRoles");

  return (
    <>
      <PageHeader title="Users" description="Account details only. Staff cannot see users' medical records." />
      <SearchBox defaultValue={q} placeholder="Email, name or phone" />
      <Table head={["User", "Joined", "Status", "Roles", ...(canManage ? ["Actions"] : [])]} empty={!rows.length}>
        {rows.map((u) => (
          <tr key={u.id}>
            <Td><p className="font-medium">{u.full_name || "—"}</p><p className="text-xs text-ink-500">{u.email}{u.phone ? ` · ${u.phone}` : ""}</p></Td>
            <Td>{fmtDate(u.created_at)}</Td>
            <Td><Badge tone={u.status === "active" ? "green" : "red"}>{u.status}</Badge></Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                {(u.roles ?? []).map((r) => (
                  <form key={r} action={revokeRole} className="inline-flex">
                    <input type="hidden" name="user" value={u.id ?? ""} /><input type="hidden" name="role" value={r} />
                    <Badge tone="brand">{r.replaceAll("_", " ")}{canRoles && u.id !== staff.id ? <button className="ml-1 text-red-700" aria-label={`Remove ${r}`}>×</button> : null}</Badge>
                  </form>
                ))}
              </div>
              {canRoles ? (
                <form action={grantRole} className="mt-2 flex gap-1">
                  <input type="hidden" name="user" value={u.id ?? ""} />
                  <select name="role" aria-label="Role" className="py-1 text-xs">{APP_ROLES.map((r) => <option key={r} value={r}>{r.replaceAll("_", " ")}</option>)}</select>
                  <button className="rounded-lg border border-line px-2 text-xs font-medium hover:bg-surface">Grant</button>
                </form>
              ) : null}
            </Td>
            {canManage ? (
              <Td>
                {u.id !== staff.id ? (
                  <form action={setStatus} className="flex flex-col gap-1">
                    <input type="hidden" name="user" value={u.id ?? ""} />
                    <input type="hidden" name="status" value={u.status === "active" ? "suspended" : "active"} />
                    {u.status === "active" ? <input name="reason" placeholder="Reason" aria-label="Reason" className="py-1 text-xs" /> : null}
                    <SubmitButton variant={u.status === "active" ? "danger" : "outline"} confirm={u.status === "active" ? "Suspend this account?" : undefined}>
                      {u.status === "active" ? "Suspend" : "Reactivate"}
                    </SubmitButton>
                  </form>
                ) : null}
              </Td>
            ) : null}
          </tr>
        ))}
      </Table>
      <Pagination page={page} hasNext={(data?.length ?? 0) > PAGE} base={`/users${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
    </>
  );
}
