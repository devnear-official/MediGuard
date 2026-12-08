// POST { confirm: "DELETE" } → permanently deletes the caller's account, their family members'
// files and all database rows (via ON DELETE CASCADE from auth.users).
import { z } from "zod";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { adminClient, RECORDS_BUCKET, userClient } from "../_shared/supabase.ts";

const Body = z.object({ confirm: z.literal("DELETE") });

async function removePrefix(admin: ReturnType<typeof adminClient>, bucket: string, prefix: string) {
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 100 });
    if (error || !data?.length) return;
    const paths = data.filter((o) => o.id).map((o) => `${prefix}/${o.name}`);
    if (!paths.length) return;
    await admin.storage.from(bucket).remove(paths);
    if (data.length < 100) return;
  }
}

Deno.serve(handler("delete-account", ["POST"], async (req) => {
  await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const { data: auth } = await sb.auth.getUser();
  const user = auth.user;
  if (!user) throw new HttpError(401, "unauthorized");

  const admin = adminClient();
  // Only members this user OWNS are deleted (members shared with them as caregiver are untouched).
  const { data: members } = await admin.from("family_members").select("id").eq("owner_id", user.id);
  for (const m of members ?? []) await removePrefix(admin, RECORDS_BUCKET, m.id);
  await removePrefix(admin, "avatars", user.id);

  await admin.from("audit_logs").insert({ actor_id: user.id, action: "account.delete", entity_type: "profile", entity_id: user.id });
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw new HttpError(500, "delete_failed");

  return json(req, { deleted: true });
}));
