import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { View } from "react-native";
import { z } from "zod";
import { useAccessLevel, useActiveMember } from "@/api/members";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import {
  Badge, Button, Card, Divider, EmptyState, ErrorState, FormChips, FormDate, FormInput, ListRow, LoadingState, Notice, Screen, SectionTitle,
  todayIso, useZodForm,
} from "@/components/ui";
import { unwrap } from "@/lib/db";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const formSchema = z.object({
  doctor_name: z.string().trim().min(1, "validation.required").max(120, "validation.tooLong"),
  facility_name: z.string().trim().max(200, "validation.tooLong").optional(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "validation.time"),
  reason: z.string().trim().max(500, "validation.tooLong").optional(),
  reminder_minutes_before: z.coerce.number().int().min(0).max(10080),
});

/** Appointments: the server sends a reminder (push + inbox) `reminder_minutes_before` the visit. */
export default function Appointments() {
  const { t, date, time } = useT();
  const qc = useQueryClient();
  const { member } = useActiveMember();
  const access = useAccessLevel(member?.id);
  const list = useQuery({
    queryKey: ["appointments", member?.id, "all"],
    enabled: !!member,
    queryFn: async () => unwrap(await supabase.from("appointments").select("*").eq("family_member_id", member!.id).order("scheduled_at", { ascending: false }).limit(50)),
  });
  const add = useMutation({
    mutationFn: async (v: z.output<typeof formSchema>) =>
      unwrap(await supabase.from("appointments").insert({
        family_member_id: member!.id, doctor_name: v.doctor_name, facility_name: v.facility_name || null, reason: v.reason || null,
        scheduled_at: new Date(`${v.day}T${v.time}:00`).toISOString(), reminder_minutes_before: v.reminder_minutes_before,
      })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["appointments"] }),
  });
  const setStatus = useMutation({
    mutationFn: async (v: { id: string; status: "completed" | "cancelled" }) => unwrap(await supabase.from("appointments").update({ status: v.status }).eq("id", v.id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["appointments"] }),
  });
  const { control, handleSubmit, reset, formState } = useZodForm(formSchema, { doctor_name: "", day: todayIso(), time: "17:00", reminder_minutes_before: 120 });
  const onSubmit = handleSubmit(async (v) => { await add.mutateAsync(v); reset({ doctor_name: "", day: todayIso(), time: "17:00", reminder_minutes_before: 120 }); });

  const now = Date.now();
  const upcoming = (list.data ?? []).filter((a) => a.status === "scheduled" && new Date(a.scheduled_at).getTime() >= now).reverse();
  const past = (list.data ?? []).filter((a) => !upcoming.includes(a));
  const canEdit = (access.data ?? 0) >= 2;
  const hhmm = (iso: string) => new Date(iso).toTimeString().slice(0, 5);

  return (
    <Screen title={t("appointments.title")} refreshing={list.isRefetching} onRefresh={() => { list.refetch(); }}>
      <MemberSwitcher />
      {list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : (
        <>
          <SectionTitle title={t("home.upcoming")} />
          {upcoming.length ? upcoming.map((a) => (
            <Card key={a.id} className="mb-2">
              <ListRow icon="calendar" title={a.doctor_name} subtitle={`${date(a.scheduled_at)} · ${time(hhmm(a.scheduled_at))}${a.facility_name ? ` · ${a.facility_name}` : ""}`} />
              {canEdit ? (
                <View className="flex-row gap-2">
                  <Button title={t("appointments.done")} size="sm" variant="secondary" className="flex-1" onPress={() => setStatus.mutate({ id: a.id, status: "completed" })} />
                  <Button title={t("appointments.cancel")} size="sm" variant="ghost" className="flex-1" onPress={() => setStatus.mutate({ id: a.id, status: "cancelled" })} />
                </View>
              ) : null}
            </Card>
          )) : <EmptyState icon="calendar-outline" title={t("appointments.empty")} />}
          {past.length ? (
            <>
              <SectionTitle title={t("appointments.past")} />
              <Card className="py-1">
                {past.map((a, i) => (
                  <View key={a.id}>{i > 0 ? <Divider /> : null}
                    <ListRow title={a.doctor_name} subtitle={date(a.scheduled_at)} right={<Badge label={a.status} />} />
                  </View>
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
      {canEdit ? (
        <>
          <SectionTitle title={t("appointments.add")} />
          {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
          <FormInput control={control} name="doctor_name" label={t("records.doctor")} />
          <FormInput control={control} name="facility_name" label={t("records.facility")} optional />
          <View className="flex-row gap-2">
            <View className="flex-1"><FormDate control={control} name="day" label={t("records.date")} minimumDate={new Date()} /></View>
            <View className="flex-1"><FormDate control={control} name="time" label={t("appointments.time")} mode="time" /></View>
          </View>
          <FormChips control={control} name="reminder_minutes_before" label={t("appointments.remindBefore")}
            options={([[30, "30m"], [120, "2h"], [1440, "1d"]] as const).map(([v, l]) => ({ value: v, label: l }))} />
          <FormInput control={control} name="reason" label={t("records.reason")} optional />
          <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} disabled={!member} onPress={() => onSubmit()} />
        </>
      ) : null}
    </Screen>
  );
}
