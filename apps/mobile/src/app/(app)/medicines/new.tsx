import { medicationSchema, SCHEDULE_FREQUENCIES, scheduleSchema, zodFieldErrors, type ScheduleFrequency } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { useMedicineSearch } from "@/api/directory";
import { useActiveMember } from "@/api/members";
import { checkSafety, useCreateMedication } from "@/api/medications";
import {
  Button, Card, ChipGroup, DateField, Field, FormChips, FormDate, FormInput, IconButton, Input, Notice, Screen, SectionTitle, Text, todayIso, useZodForm,
} from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";

const UNITS = ["tablet", "capsule", "ml", "drop", "puff", "injection", "sachet"] as const;

export default function NewMedication() {
  const { t, time, lang } = useT();
  const params = useLocalSearchParams<{ name?: string; catalog?: string; generic?: string; strength?: string; form?: string }>();
  const { member } = useActiveMember();
  const create = useCreateMedication();
  const slots = useAppStore((s) => s.doseSlots);
  const [generic, setGeneric] = useState<string | null>(params.generic ?? null);
  const [frequency, setFrequency] = useState<ScheduleFrequency>("daily");
  const [times, setTimes] = useState<string[]>([slots[0], slots[2]]);
  const [days, setDays] = useState<number[]>([]);
  const [interval, setInterval] = useState("2");
  const [scheduleErrors, setScheduleErrors] = useState<Record<string, string>>({});

  const { control, handleSubmit, formState, watch, setValue } = useZodForm(medicationSchema, {
    family_member_id: member?.id ?? "",
    name: params.name ?? "",
    catalog_id: params.catalog ?? null,
    strength: params.strength ?? undefined,
    dosage_form: params.form ?? undefined,
    dose_amount: "1",
    dose_unit: "tablet",
    start_date: todayIso(),
    refill_threshold_days: "5",
  });
  const name = watch("name") as string;
  const catalogId = watch("catalog_id");
  const suggestions = useMedicineSearch(catalogId ? "" : name ?? "");

  const onSubmit = handleSubmit(async (values) => {
    const sched = scheduleSchema.safeParse({ frequency, times, days_of_week: days, interval_days: interval, timezone: "Asia/Dhaka" });
    if (!sched.success) return setScheduleErrors(zodFieldErrors(sched.error));
    setScheduleErrors({});
    const doCreate = async () => {
      await create.mutateAsync({ med: { ...values, family_member_id: member!.id }, schedule: sched.data, generic });
      router.back();
    };
    try {
      const s = await checkSafety(member!.id, values.name, generic);
      const warnings = [
        ...s.allergy_matches.map((a) => t("medicines.allergyWarning", { member: member!.full_name, allergen: a.allergen })),
        ...s.interactions.map((i) => `${t("medicines.interactionWarning", { med: i.with_medication })}\n${lang === "bn" && i.description_bn ? i.description_bn : i.description_en}`),
      ];
      if (warnings.length) {
        return Alert.alert(t("medicines.safetyTitle"), warnings.join("\n\n"), [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("medicines.addAnyway"), style: "destructive", onPress: () => { doCreate(); } },
        ]);
      }
    } catch { /* safety check is advisory; continue */ }
    await doCreate();
  });

  return (
    <Screen title={t("medicines.add")}>
      {create.error ? <Notice tone="danger">{t(errorKey(create.error))}</Notice> : null}
      <FormInput control={control} name="name" label={t("scanner.medicine")} autoCorrect={false}
        onChangeText={(v) => { setValue("name", v); setValue("catalog_id", null); setGeneric(null); }} />
      {!catalogId && (suggestions.data?.length ?? 0) > 0 ? (
        <Card className="-mt-2 mb-4 py-1">
          {suggestions.data!.slice(0, 5).map((s) => (
            <Pressable key={s.id} accessibilityRole="button" className="min-h-[48px] justify-center py-1"
              onPress={() => {
                setValue("name", s.brand_name ?? "");
                setValue("catalog_id", s.id);
                setValue("strength", s.strength ?? undefined);
                setValue("dosage_form", s.dosage_form ?? undefined);
                setGeneric(s.generic_name);
              }}>
              <Text weight="semibold">{s.brand_name} {s.strength ?? ""}</Text>
              <Text variant="caption" tone="muted">{s.generic_name} · {s.manufacturer ?? ""}</Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
      {generic ? <Text variant="caption" tone="teal" className="-mt-2 mb-3">{`${t("catalog.generic")}: ${generic}`}</Text> : null}
      <View className="flex-row gap-2">
        <View className="flex-1"><FormInput control={control} name="strength" label={t("scanner.strength")} placeholder="500 mg" optional /></View>
        <View className="w-28"><FormInput control={control} name="dose_amount" label={t("medicines.dose")} keyboardType="decimal-pad" /></View>
      </View>
      <FormChips control={control} name="dose_unit" label={t("medicines.unit")} options={UNITS.map((u) => ({ value: u, label: u }))} />

      <SectionTitle title={t("medicines.times")} />
      <ChipGroup label={t("medicines.frequency")} value={frequency} onChange={(v) => setFrequency(v as ScheduleFrequency)}
        options={SCHEDULE_FREQUENCIES.map((f) => ({ value: f, label: t(`frequency.${f}`) }))} />
      {frequency === "specific_days" ? (
        <ChipGroup multiple value={days} onChange={(v) => setDays(v as number[])} error={scheduleErrors.days_of_week}
          options={[0, 1, 2, 3, 4, 5, 6].map((d) => ({ value: d, label: t(`medicines.days.${d}`) }))} />
      ) : null}
      {frequency === "interval" ? (
        <Input label={t("medicines.frequency")} value={interval} onChangeText={setInterval} keyboardType="number-pad" error={scheduleErrors.interval_days} hint="2 = every 2 days" />
      ) : null}
      {frequency !== "as_needed" ? (
        <Field error={scheduleErrors.times}>
          {times.map((tm, i) => (
            <View key={`${tm}${i}`} className="flex-row items-center">
              <View className="flex-1">
                <DateField mode="time" value={tm} onChange={(v) => v && setTimes((arr) => arr.map((x, j) => (j === i ? v : x)).sort())} />
              </View>
              <IconButton icon="remove-circle-outline" label={t("common.delete")} onPress={() => setTimes((arr) => arr.filter((_, j) => j !== i))} />
            </View>
          ))}
          {times.length < 8 ? (
            <Button title={t("medicines.addTime")} size="sm" variant="outline" icon="add"
              onPress={() => setTimes((arr) => [...arr, slots.find((s) => !arr.includes(s)) ?? "12:00"].sort())} />
          ) : null}
          <Text variant="caption" tone="muted" className="mt-1">{times.map(time).join(" · ")}</Text>
        </Field>
      ) : <Text tone="muted" className="mb-4">{t("medicines.noSchedule")}</Text>}

      <FormDate control={control} name="start_date" label={t("medicines.startDate")} />
      <FormDate control={control} name="end_date" label={t("medicines.endDate")} optional />
      <FormInput control={control} name="instructions" label={t("scanner.instructions")} optional />
      <SectionTitle title={t("medicines.stock")} />
      <FormInput control={control} name="stock_quantity" label={t("medicines.stock")} keyboardType="decimal-pad" optional />
      <FormInput control={control} name="refill_threshold_days" label={t("medicines.refillThreshold")} keyboardType="number-pad" />
      <FormDate control={control} name="expiry_date" label={t("medicines.expiry")} optional />
      <Button title={t("common.save")} size="lg" className="mt-2" loading={formState.isSubmitting || create.isPending} disabled={!member} onPress={() => onSubmit()} />
    </Screen>
  );
}
