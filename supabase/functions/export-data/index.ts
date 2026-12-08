// GET → a JSON export of everything the caller OWNS (data portability). Reads go through RLS.
// File contents are not embedded; each file gets a 1-hour signed URL.
import { handler, HttpError, json } from "../_shared/http.ts";
import { adminClient, RECORDS_BUCKET, requireUser, userClient } from "../_shared/supabase.ts";

const MEMBER_TABLES = [
  "medical_records", "prescriptions", "allergies", "medical_conditions", "doctor_visits", "lab_reports",
  "medications", "health_metrics", "health_goals", "appointments", "health_expenses", "emergency_profiles",
] as const;

Deno.serve(handler("export-data", ["GET"], async (req) => {
  const sb = userClient(req);
  const user = await requireUser(sb);

  const recent = await adminClient().from("audit_logs").select("id", { count: "exact", head: true })
    .eq("actor_id", user.id).eq("action", "account.export").gte("created_at", new Date(Date.now() - 3600_000).toISOString());
  if ((recent.count ?? 0) >= 3) throw new HttpError(429, "rate_limited");

  const { data: profile } = await sb.from("profiles").select("*").eq("id", user.id).single();
  const { data: members } = await sb.from("family_members").select("*").eq("owner_id", user.id);
  const ids = (members ?? []).map((m) => m.id);

  const out: Record<string, unknown> = { exported_at: new Date().toISOString(), profile, email: user.email, family_members: members };
  for (const t of MEMBER_TABLES) {
    const { data } = ids.length ? await sb.from(t).select("*").in("family_member_id", ids) : { data: [] };
    out[t] = data ?? [];
  }
  const rxIds = (out.prescriptions as { id: string }[]).map((r) => r.id);
  const medIds = (out.medications as { id: string }[]).map((r) => r.id);
  const labIds = (out.lab_reports as { id: string }[]).map((r) => r.id);
  out.prescription_items = rxIds.length ? (await sb.from("prescription_items").select("*").in("prescription_id", rxIds)).data : [];
  out.medication_schedules = medIds.length ? (await sb.from("medication_schedules").select("*").in("medication_id", medIds)).data : [];
  out.medication_logs = ids.length ? (await sb.from("medication_logs").select("*").in("family_member_id", ids)).data : [];
  out.lab_report_results = labIds.length ? (await sb.from("lab_report_results").select("*").in("lab_report_id", labIds)).data : [];
  out.blood_donor = (await sb.from("blood_donors").select("*").eq("user_id", user.id).maybeSingle()).data;
  out.notification_preferences = (await sb.from("notification_preferences").select("*").eq("user_id", user.id).maybeSingle()).data;

  const files = (out.medical_records as { id: string; storage_path: string | null }[]).filter((r) => r.storage_path);
  if (files.length) {
    const { data: signed } = await sb.storage.from(RECORDS_BUCKET).createSignedUrls(files.map((f) => f.storage_path!), 3600);
    out.file_links = (signed ?? []).map((s, i) => ({ record_id: files[i]!.id, url: s.signedUrl, expires_in: 3600 }));
  }

  await adminClient().from("audit_logs").insert({ actor_id: user.id, action: "account.export", entity_type: "profile", entity_id: user.id });
  return json(req, out, 200, { "Content-Disposition": `attachment; filename="medibox-export-${new Date().toISOString().slice(0, 10)}.json"` });
}));
