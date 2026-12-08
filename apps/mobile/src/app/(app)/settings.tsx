import { profileSchema, type Language } from "@medibox/shared";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { deleteMyAccount, exportMyData, useNotificationPrefs, useProfile, useUpdatePrefs, useUpdateProfile } from "@/api/misc";
import { Button, Card, ChipGroup, DateField, Divider, FormInput, Input, Notice, Screen, SectionTitle, Text, ToggleRow, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";
import { useAuth } from "@/stores/auth";

export default function Settings() {
  const { t, lang } = useT();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const [doseSlots, setDoseSlots] = [useAppStore((s) => s.doseSlots), useAppStore((s) => s.setDoseSlots)];
  const profile = useProfile();
  const updateProfile = useUpdateProfile();
  const prefs = useNotificationPrefs();
  const updatePrefs = useUpdatePrefs();
  const signOut = useAuth((s) => s.signOut);
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, reset, formState } = useZodForm(profileSchema, { full_name: "", preferred_language: lang, timezone: "Asia/Dhaka" });

  useEffect(() => {
    if (profile.data) reset({ full_name: profile.data.full_name, phone: profile.data.phone ?? "", preferred_language: profile.data.preferred_language, timezone: profile.data.timezone });
  }, [profile.data, reset]);

  const saveProfile = handleSubmit(async (v) => {
    await updateProfile.mutateAsync({ full_name: v.full_name, phone: v.phone ?? null, preferred_language: v.preferred_language, timezone: v.timezone });
  });

  const changeLanguage = (l: Language) => {
    setLanguage(l);
    updateProfile.mutate({ preferred_language: l });
  };

  const doExport = async () => {
    setBusy("export");
    setError(null);
    try {
      const data = await exportMyData();
      const file = new File(Paths.cache, `medibox-export-${new Date().toISOString().slice(0, 10)}.json`);
      if (file.exists) file.delete();
      file.create();
      file.write(JSON.stringify(data, null, 2));
      await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: t("settings.exportReady") });
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setBusy(null);
    }
  };

  const doDelete = () =>
    Alert.alert(t("settings.deleteAccount"), t("settings.deleteWarning"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.delete"), style: "destructive", onPress: async () => {
        setBusy("delete");
        try { await deleteMyAccount(); await signOut(); } catch (e) { setError(t(errorKey(e))); setBusy(null); }
      } },
    ]);

  const p = prefs.data;
  const pref = (key: "medication_reminders" | "appointment_reminders" | "refill_reminders" | "follow_up_reminders" | "caregiver_alerts" | "blood_requests", label: string) => (
    <ToggleRow label={label} value={p ? Boolean(p[key]) : true} disabled={!p} onChange={(v) => updatePrefs.mutate({ [key]: v })} />
  );

  return (
    <Screen title={t("settings.title")}>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <SectionTitle title={t("settings.language")} />
      <ChipGroup value={lang} onChange={(v) => changeLanguage(v as Language)} options={[{ value: "bn", label: "বাংলা" }, { value: "en", label: "English" }]} />

      <SectionTitle title={t("settings.profile")} />
      <Card>
        <FormInput control={control} name="full_name" label={t("auth.fullName")} />
        <FormInput control={control} name="phone" label={t("settings.phone")} keyboardType="phone-pad" optional placeholder="01XXXXXXXXX" />
        <Button title={t("common.save")} variant="secondary" loading={formState.isSubmitting} onPress={() => saveProfile()} />
      </Card>

      <SectionTitle title={t("settings.notifications")} />
      <Card className="py-1">
        {pref("medication_reminders", t("settings.medicationReminders"))}
        <Divider />
        {pref("appointment_reminders", t("settings.appointmentReminders"))}
        {pref("refill_reminders", t("settings.refillReminders"))}
        {pref("follow_up_reminders", t("settings.followUpReminders"))}
        {pref("caregiver_alerts", t("settings.caregiverAlerts"))}
        {pref("blood_requests", t("settings.bloodRequests"))}
        <Divider />
        <Text variant="label" weight="medium" className="mt-3">{t("medicines.times")}</Text>
        <View className="flex-row gap-2">
          {doseSlots.map((s, i) => (
            <View key={i} className="flex-1">
              <DateField mode="time" value={s} onChange={(v) => { if (!v) return; const next = [...doseSlots] as [string, string, string]; next[i] = v; setDoseSlots(next); }} />
            </View>
          ))}
        </View>
        <Text variant="label" weight="medium">{t("settings.quietHours")}</Text>
        <View className="flex-row gap-2">
          <View className="flex-1"><DateField mode="time" optional value={p?.quiet_hours_start?.slice(0, 5)} onChange={(v) => updatePrefs.mutate({ quiet_hours_start: v ?? null })} /></View>
          <View className="flex-1"><DateField mode="time" optional value={p?.quiet_hours_end?.slice(0, 5)} onChange={(v) => updatePrefs.mutate({ quiet_hours_end: v ?? null })} /></View>
        </View>
      </Card>

      <SectionTitle title={t("settings.privacy")} />
      <Card>
        <Button title={t("settings.exportData")} icon="download-outline" variant="outline" loading={busy === "export"} onPress={doExport} />
        <Text variant="caption" tone="muted" className="mb-2 mt-5">{t("settings.deleteWarning")}</Text>
        <Input value={confirmText} onChangeText={setConfirmText} autoCapitalize="characters" placeholder="DELETE" />
        <Button title={t("settings.deleteAccount")} icon="trash-outline" variant="danger" disabled={confirmText !== "DELETE"} loading={busy === "delete"} onPress={doDelete} />
      </Card>
    </Screen>
  );
}
