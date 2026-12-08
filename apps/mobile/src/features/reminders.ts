import { addDaysIso, localDateIso } from "@medibox/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { toScheduleLike } from "@/api/medications";
import { useNotificationPrefs } from "@/api/misc";
import { unwrap } from "@/lib/db";
import { useT } from "@/lib/i18n";
import { ensureNotificationSetup, registerPushToken, syncLocalReminders } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";
import { useUserId } from "@/stores/auth";

/**
 * Keeps on-device dose reminders in sync for family members this user OWNS (caregivers receive
 * server-side "dose not marked" alerts instead, so nobody gets duplicates).
 */
export function useReminderSync() {
  const userId = useUserId();
  const { lang } = useT();
  const prefs = useNotificationPrefs();
  const today = localDateIso(new Date(), "Asia/Dhaka");

  const data = useQuery({
    queryKey: ["reminderData", userId, today],
    enabled: !!userId,
    queryFn: async () => {
      const meds = unwrap(await supabase.from("medications")
        .select("id, name, dose_amount, dose_unit, family_member_id, family_members!inner(full_name, owner_id), medication_schedules(*)")
        .eq("status", "active").eq("family_members.owner_id", userId!));
      const logs = unwrap(await supabase.from("medication_logs").select("medication_id, scheduled_for")
        .in("medication_id", meds.map((m) => m.id).length ? meds.map((m) => m.id) : ["00000000-0000-0000-0000-000000000000"])
        .gte("scheduled_for", new Date().toISOString())
        .lte("scheduled_for", new Date(`${addDaysIso(today, 4)}T00:00:00+06:00`).toISOString()));
      return { meds, logs };
    },
  });

  useEffect(() => {
    if (!userId) return;
    ensureNotificationSetup().then((granted) => { if (granted) registerPushToken(userId); });
  }, [userId]);

  useEffect(() => {
    if (!data.data || prefs.isLoading) return;
    const enabled = prefs.data?.medication_reminders !== false;
    const logged = new Set(data.data.logs.map((l) => `${l.medication_id}|${new Date(l.scheduled_for).toISOString()}`));
    syncLocalReminders(
      data.data.meds.map((m) => ({
        id: m.id, name: m.name, dose_amount: Number(m.dose_amount), dose_unit: m.dose_unit,
        memberName: (m.family_members as unknown as { full_name: string }).full_name,
        schedules: m.medication_schedules.map(toScheduleLike),
      })),
      logged, lang, enabled,
    ).catch(() => {});
  }, [data.data, prefs.data, prefs.isLoading, lang]);
}
