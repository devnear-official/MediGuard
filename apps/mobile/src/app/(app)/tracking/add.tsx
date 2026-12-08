import { healthMetricSchema, METRIC_TYPES, METRIC_UNITS, type MetricType } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { z } from "zod";
import { useActiveMember } from "@/api/members";
import { useAddMetric } from "@/api/misc";
import { Button, FormChips, FormDate, FormInput, Notice, Screen, Text, todayIso, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

// The form collects a date and a time; they are combined into measured_at on submit.
const formSchema = z.object({
  metric_type: z.enum(METRIC_TYPES),
  value: z.string().min(1, "validation.required"),
  value2: z.string().optional(),
  context: z.enum(["fasting", "after_meal", "random", "resting", "other"]).optional(),
  day: z.string().min(10, "validation.date"),
  time: z.string().min(4, "validation.time"),
  note: z.string().max(500, "validation.tooLong").optional(),
});

export default function AddMetric() {
  const { t } = useT();
  const { type } = useLocalSearchParams<{ type?: MetricType }>();
  const { member } = useActiveMember();
  const add = useAddMetric();
  const now = new Date();
  const { control, handleSubmit, watch, setError, formState } = useZodForm(formSchema, {
    metric_type: type ?? "blood_pressure", value: "", day: todayIso(),
    time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
  });
  const metric = watch("metric_type") as MetricType;

  const onSubmit = handleSubmit(async (f) => {
    const parsed = healthMetricSchema.safeParse({
      family_member_id: member?.id, metric_type: f.metric_type, value: f.value, value2: f.value2 || undefined,
      context: f.context, note: f.note || undefined, measured_at: new Date(`${f.day}T${f.time}:00`).toISOString(),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] === "value2" ? "value2" : "value";
        setError(field, { message: issue.message });
      }
      return;
    }
    await add.mutateAsync(parsed.data);
    router.back();
  });

  return (
    <Screen title={t("tracking.add")}>
      {member ? <Text variant="caption" tone="muted" className="mb-3">{`${t("home.viewing")}: ${member.full_name}`}</Text> : null}
      {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
      <FormChips control={control} name="metric_type" options={METRIC_TYPES.map((m) => ({ value: m, label: t(`metrics.${m}`) }))} />
      <View className="flex-row gap-2">
        <View className="flex-1">
          <FormInput control={control} name="value" keyboardType="decimal-pad"
            label={metric === "blood_pressure" ? `${t("tracking.systolic")} (${METRIC_UNITS[metric]})` : `${t("tracking.value")} (${METRIC_UNITS[metric]})`} />
        </View>
        {metric === "blood_pressure" ? (
          <View className="flex-1"><FormInput control={control} name="value2" label={t("tracking.diastolic")} keyboardType="decimal-pad" /></View>
        ) : null}
      </View>
      {metric === "blood_glucose" || metric === "blood_pressure" || metric === "heart_rate" ? (
        <FormChips control={control} name="context" label={t("tracking.context")}
          options={(["fasting", "after_meal", "random", "resting"] as const).map((c) => ({ value: c, label: t(`tracking.contexts.${c}`) }))} />
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1"><FormDate control={control} name="day" label={t("tracking.measuredAt")} maximumDate={new Date()} /></View>
        <View className="flex-1"><FormDate control={control} name="time" label=" " mode="time" /></View>
      </View>
      <FormInput control={control} name="note" label={t("family.notes")} optional />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} disabled={!member} onPress={() => onSubmit()} />
    </Screen>
  );
}
