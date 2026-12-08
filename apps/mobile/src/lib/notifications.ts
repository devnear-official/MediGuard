import { expandSchedules, translate, type Language, type ScheduleLike } from "@medibox/shared";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

/**
 * Medicine reminders are LOCAL notifications scheduled on the device, so they fire even with no
 * internet. They are rebuilt (cancel + reschedule) whenever medicines or dose logs change and on
 * app start. The server only pushes appointment/refill/caregiver notifications (no duplicates).
 */
const DOSE_PREFIX = "dose:";
const HORIZON_DAYS = 3;
const MAX_SCHEDULED = 60; // iOS allows 64 pending local notifications per app

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationSetup(): Promise<boolean> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("reminders", {
      name: "Medicine & health reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#0F3D8C",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
    });
  }
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

/** Registers this device for server push (appointments, refills, caregiver alerts). */
export async function registerPushToken(userId: string): Promise<void> {
  if (!Device.isDevice) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!projectId) return; // push requires an EAS project id; local reminders still work
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await supabase.from("push_tokens").upsert(
      { user_id: userId, token, platform: Platform.OS === "ios" ? "ios" : "android", last_seen_at: new Date().toISOString() },
      { onConflict: "token" },
    );
  } catch {
    // Non-fatal: the in-app notification inbox still works.
  }
}

export interface ReminderMedication {
  id: string;
  name: string;
  dose_amount: number;
  dose_unit: string;
  memberName: string;
  schedules: ScheduleLike[];
}

/** Rebuilds all local dose reminders for the next few days. Idempotent. */
export async function syncLocalReminders(
  meds: ReminderMedication[],
  loggedKeys: Set<string>,
  lang: Language,
  enabled = true,
): Promise<number> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled.filter((n) => n.identifier.startsWith(DOSE_PREFIX)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!enabled || !meds.length) return 0;

  const now = new Date();
  const from = now.toISOString().slice(0, 10);
  const to = new Date(now.getTime() + HORIZON_DAYS * 86_400_000).toISOString().slice(0, 10);
  const byId = new Map(meds.map((m) => [m.id, m]));
  const doses = expandSchedules(meds.flatMap((m) => m.schedules), from, to)
    .filter((d) => d.at > now && !loggedKeys.has(`${d.medicationId}|${d.at.toISOString()}`))
    .slice(0, MAX_SCHEDULED);

  for (const d of doses) {
    const m = byId.get(d.medicationId);
    if (!m) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: `${DOSE_PREFIX}${d.medicationId}:${d.at.getTime()}`,
      content: {
        title: `💊 ${m.name}`,
        // Lock-screen text is minimal on purpose (privacy): no diagnosis, just the reminder.
        body: `${m.memberName} · ${m.dose_amount} ${m.dose_unit} — ${translate(lang, "medicines.markTaken")}?`,
        data: { kind: "dose", medication_id: d.medicationId, scheduled_for: d.at.toISOString() },
        sound: "default",
        ...(Platform.OS === "android" ? { channelId: "reminders" } : {}),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: d.at },
    });
  }
  return doses.length;
}

export async function cancelAllReminders(): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();
}
