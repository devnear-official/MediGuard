// Scheduled job (every 5 minutes via Supabase Cron → HTTP POST with `Authorization: Bearer $CRON_SECRET`).
//
// 1. Creates server-side reminders: appointments, refills, follow-ups, caregiver missed-dose alerts.
//    Each has a dedupe_key so re-runs never duplicate a notification.
// 2. Delivers pending notifications through the Expo Push API, honouring preferences and quiet hours.
//
// Personal medication reminders are scheduled ON THE DEVICE (expo-notifications) so they work offline;
// the server does not push them, which avoids duplicate alerts.
import { handler, HttpError, json, requireEnv } from "../_shared/http.ts";
import { expandSchedules, predictRefill, type ScheduleLike } from "../_shared/medication.ts";
import { localDateIso, tzOffsetMinutes } from "../_shared/time.ts";
import { adminClient } from "../_shared/supabase.ts";

type Admin = ReturnType<typeof adminClient>;
type Prefs = {
  user_id: string;
  appointment_reminders: boolean;
  refill_reminders: boolean;
  follow_up_reminders: boolean;
  caregiver_alerts: boolean;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
};
type NewNotification = {
  user_id: string;
  family_member_id?: string;
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  dedupe_key: string;
};

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Users who should hear about a member: owner, linked account and (optionally) caregivers. */
async function audienceFor(admin: Admin, memberIds: string[], includeCaregivers: boolean) {
  const map = new Map<string, Set<string>>();
  if (!memberIds.length) return map;
  const { data: members } = await admin.from("family_members").select("id, owner_id, linked_user_id").in("id", memberIds);
  for (const m of members ?? []) {
    const s = new Set<string>([m.owner_id]);
    if (m.linked_user_id) s.add(m.linked_user_id);
    map.set(m.id, s);
  }
  if (includeCaregivers) {
    const { data: cgs } = await admin.from("caregiver_permissions")
      .select("family_member_id, caregiver_user_id, expires_at")
      .in("family_member_id", memberIds).eq("status", "accepted").is("revoked_at", null);
    for (const c of cgs ?? []) {
      if (c.caregiver_user_id && (!c.expires_at || new Date(c.expires_at) > new Date())) {
        map.get(c.family_member_id)?.add(c.caregiver_user_id);
      }
    }
  }
  return map;
}

async function insertNotifications(admin: Admin, rows: NewNotification[]): Promise<number> {
  if (!rows.length) return 0;
  const { data } = await admin.from("notifications")
    .upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true }).select("id");
  return data?.length ?? 0;
}

async function prefsFor(admin: Admin, userIds: string[]): Promise<Map<string, Prefs>> {
  const { data } = userIds.length
    ? await admin.from("notification_preferences").select("*").in("user_id", userIds)
    : { data: [] as Prefs[] };
  return new Map((data ?? []).map((p: Prefs) => [p.user_id, p]));
}

async function appointmentReminders(admin: Admin, now: Date): Promise<NewNotification[]> {
  const horizon = new Date(now.getTime() + 7 * 86_400_000).toISOString();
  const { data } = await admin.from("appointments")
    .select("id, family_member_id, doctor_name, facility_name, scheduled_at, reminder_minutes_before, family_members(full_name)")
    .eq("status", "scheduled").gte("scheduled_at", now.toISOString()).lte("scheduled_at", horizon);
  const due = (data ?? []).filter((a) =>
    new Date(a.scheduled_at).getTime() - a.reminder_minutes_before * 60_000 <= now.getTime());
  const audience = await audienceFor(admin, [...new Set(due.map((a) => a.family_member_id))], true);
  const prefs = await prefsFor(admin, [...new Set([...audience.values()].flatMap((s) => [...s]))]);
  return due.flatMap((a) => [...(audience.get(a.family_member_id) ?? [])]
    .filter((u) => prefs.get(u)?.appointment_reminders !== false)
    .map((u) => ({
      user_id: u, family_member_id: a.family_member_id, type: "appointment_reminder",
      title: "Upcoming appointment",
      body: `${(a.family_members as unknown as { full_name: string })?.full_name ?? ""}: ${a.doctor_name}${a.facility_name ? ` at ${a.facility_name}` : ""}`,
      data: { appointment_id: a.id, scheduled_at: a.scheduled_at },
      dedupe_key: `appt:${a.id}:${a.scheduled_at}`,
    })));
}

async function followUpReminders(admin: Admin, now: Date): Promise<NewNotification[]> {
  const tomorrow = localDateIso(new Date(now.getTime() + 86_400_000), "Asia/Dhaka");
  const { data } = await admin.from("doctor_visits")
    .select("id, family_member_id, doctor_name, follow_up_date").eq("follow_up_date", tomorrow);
  const audience = await audienceFor(admin, [...new Set((data ?? []).map((v) => v.family_member_id))], false);
  const prefs = await prefsFor(admin, [...new Set([...audience.values()].flatMap((s) => [...s]))]);
  return (data ?? []).flatMap((v) => [...(audience.get(v.family_member_id) ?? [])]
    .filter((u) => prefs.get(u)?.follow_up_reminders !== false)
    .map((u) => ({
      user_id: u, family_member_id: v.family_member_id, type: "follow_up",
      title: "Follow-up visit tomorrow", body: `Follow-up with ${v.doctor_name} is due tomorrow.`,
      data: { doctor_visit_id: v.id }, dedupe_key: `followup:${v.id}`,
    })));
}

async function medicationJobs(admin: Admin, now: Date): Promise<NewNotification[]> {
  const { data: meds } = await admin.from("medications")
    .select("id, family_member_id, name, dose_amount, stock_quantity, refill_threshold_days, medication_schedules(*)")
    .eq("status", "active").limit(5000);
  if (!meds?.length) return [];
  const memberIds = [...new Set(meds.map((m) => m.family_member_id))];
  const owners = await audienceFor(admin, memberIds, false);
  const withCaregivers = await audienceFor(admin, memberIds, true);
  const prefs = await prefsFor(admin, [...new Set([...withCaregivers.values()].flatMap((s) => [...s]))]);
  const out: NewNotification[] = [];

  // Refill: one reminder per predicted run-out date.
  for (const m of meds) {
    const schedules = (m.medication_schedules ?? []) as ScheduleLike[];
    const today = localDateIso(now, schedules[0]?.timezone ?? "Asia/Dhaka");
    const p = predictRefill(m.stock_quantity, Number(m.dose_amount), schedules, today, m.refill_threshold_days);
    if (p.needsRefill && p.runOutDate) {
      for (const u of owners.get(m.family_member_id) ?? []) {
        if (prefs.get(u)?.refill_reminders === false) continue;
        out.push({
          user_id: u, family_member_id: m.family_member_id, type: "refill_reminder",
          title: "Time to refill", body: `${m.name}: about ${p.daysRemaining} day(s) left.`,
          data: { medication_id: m.id, run_out_date: p.runOutDate }, dedupe_key: `refill:${m.id}:${p.runOutDate}`,
        });
      }
    }
  }

  // Missed doses (due 60–180 minutes ago, not logged) → caregivers only.
  const from = new Date(now.getTime() - 180 * 60_000);
  const to = new Date(now.getTime() - 60 * 60_000);
  const schedules = meds.flatMap((m) => (m.medication_schedules ?? []) as ScheduleLike[]);
  const doses = expandSchedules(schedules, localDateIso(from, "Asia/Dhaka"), localDateIso(to, "Asia/Dhaka"))
    .filter((d) => d.at >= from && d.at <= to);
  if (doses.length) {
    const { data: logs } = await admin.from("medication_logs").select("medication_id, scheduled_for")
      .in("medication_id", [...new Set(doses.map((d) => d.medicationId))])
      .gte("scheduled_for", from.toISOString()).lte("scheduled_for", to.toISOString());
    const logged = new Set((logs ?? []).map((l) => `${l.medication_id}|${new Date(l.scheduled_for).toISOString()}`));
    const byId = new Map(meds.map((m) => [m.id, m]));
    for (const d of doses) {
      if (logged.has(`${d.medicationId}|${d.at.toISOString()}`)) continue;
      const m = byId.get(d.medicationId)!;
      const ownerSet = owners.get(m.family_member_id) ?? new Set();
      for (const u of withCaregivers.get(m.family_member_id) ?? []) {
        if (ownerSet.has(u) || prefs.get(u)?.caregiver_alerts === false) continue;
        out.push({
          user_id: u, family_member_id: m.family_member_id, type: "caregiver_alert",
          title: "Dose not marked", body: `${m.name} (${d.localTime}) has not been marked as taken.`,
          data: { medication_id: m.id, scheduled_for: d.at.toISOString() },
          dedupe_key: `missed:${m.id}:${d.at.toISOString()}`,
        });
      }
    }
  }
  return out;
}

function inQuietHours(p: Prefs | undefined, now: Date, tz: string): boolean {
  if (!p?.quiet_hours_start || !p.quiet_hours_end) return false;
  const local = new Date(now.getTime() + tzOffsetMinutes(tz, now) * 60_000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const s = toMin(p.quiet_hours_start);
  const e = toMin(p.quiet_hours_end);
  return s <= e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
}

async function deliver(admin: Admin, now: Date): Promise<{ sent: number; deferred: number }> {
  const { data: pending } = await admin.from("notifications")
    .select("id, user_id, type, title, body, data").is("sent_at", null)
    .lte("scheduled_for", now.toISOString()).order("scheduled_for").limit(500);
  if (!pending?.length) return { sent: 0, deferred: 0 };

  const userIds = [...new Set(pending.map((n) => n.user_id))];
  const [{ data: tokens }, prefs, { data: profiles }] = await Promise.all([
    admin.from("push_tokens").select("user_id, token").in("user_id", userIds),
    prefsFor(admin, userIds),
    admin.from("profiles").select("id, timezone").in("id", userIds),
  ]);
  const tz = new Map((profiles ?? []).map((p) => [p.id, p.timezone as string]));
  const byUser = new Map<string, string[]>();
  for (const t of tokens ?? []) byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t.token]);

  const messages: { to: string; title: string; body: string; data: unknown; sound: string; channelId: string }[] = [];
  const sentIds: string[] = [];
  let deferred = 0;
  for (const n of pending) {
    // Caregiver alerts and system notices bypass quiet hours; reminders wait.
    if (!["caregiver_alert", "system"].includes(n.type) && inQuietHours(prefs.get(n.user_id), now, tz.get(n.user_id) ?? "Asia/Dhaka")) {
      deferred++;
      continue;
    }
    for (const to of byUser.get(n.user_id) ?? []) {
      messages.push({ to, title: n.title, body: n.body, data: { ...n.data, notification_id: n.id, type: n.type }, sound: "default", channelId: "reminders" });
    }
    sentIds.push(n.id); // in-app inbox still shows it even with no device token
  }

  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN");
  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      body: JSON.stringify(batch),
    });
    if (res.ok) {
      const { data } = await res.json();
      const dead = (data ?? []).map((r: { status: string; details?: { error?: string } }, j: number) =>
        r.status === "error" && r.details?.error === "DeviceNotRegistered" ? batch[j]!.to : null).filter(Boolean);
      if (dead.length) await admin.from("push_tokens").delete().in("token", dead);
    }
  }
  if (sentIds.length) await admin.from("notifications").update({ sent_at: now.toISOString() }).in("id", sentIds);
  return { sent: sentIds.length, deferred };
}

Deno.serve(handler("dispatch-reminders", ["POST"], async (req) => {
  const secret = requireEnv("CRON_SECRET");
  const auth = req.headers.get("Authorization")?.replace(/^Bearer /, "") ?? "";
  if (!timingSafeEqual(auth, secret)) throw new HttpError(401, "unauthorized");

  const admin = adminClient();
  const now = new Date();
  const created = await insertNotifications(admin, [
    ...(await appointmentReminders(admin, now)),
    ...(await followUpReminders(admin, now)),
    ...(await medicationJobs(admin, now)),
  ]);
  const delivery = await deliver(admin, now);
  return json(req, { created, ...delivery });
}));
