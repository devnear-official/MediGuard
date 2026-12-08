import {
  ACTIVITY_FACTORS, ageInMonths, ageInYears, bmi, bmr, calorieTarget, fromBanglaDigits, growthBand, idealBodyWeight, lmsZScore,
  pregnancyDueDate, tdee, waterIntakeMl, type ActivityLevel, type WeightGoal,
} from "@medibox/shared";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useActiveMember } from "@/api/members";
import { useMetrics } from "@/api/misc";
import { Card, ChipGroup, DateField, Disclaimer, Input, Notice, Screen, Text, ToggleRow } from "@/components/ui";
import { unwrap } from "@/lib/db";
import { useT, type TranslationKey } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

const n = (s: string) => {
  const v = Number(fromBanglaDigits(s).trim());
  return Number.isFinite(v) && v > 0 ? v : null;
};

function Result({ value, label, note }: { value: string; label?: string; note?: string }) {
  return (
    <Card className="mt-2 items-center bg-brand-50" accessibilityLiveRegion="polite">
      <Text variant="display" tone="brand">{value}</Text>
      {label ? <Text weight="semibold" className="mt-1 text-center">{label}</Text> : null}
      {note ? <Text variant="caption" tone="muted" className="mt-1 text-center">{note}</Text> : null}
    </Card>
  );
}

const TITLES: Record<string, TranslationKey> = {
  bmi: "calculators.bmi", ibw: "calculators.ibw", energy: "calculators.tdee", water: "calculators.water",
  pregnancy: "calculators.pregnancy", growth: "calculators.growth",
};

export default function Calculator() {
  const { t, num, date } = useT();
  const { kind = "bmi" } = useLocalSearchParams<{ kind: string }>();
  const { member } = useActiveMember();
  const latestWeight = useMetrics(member?.id, "weight");

  // Pre-fill from the active member's profile and latest readings (editable).
  const [weight, setWeight] = useState("");
  const [height, setHeight] = useState("");
  const [age, setAge] = useState("");
  const [sex, setSex] = useState<"male" | "female">("female");
  const [activity, setActivity] = useState<ActivityLevel>("light");
  const [goal, setGoal] = useState<WeightGoal>("maintain");
  const [exercise, setExercise] = useState("0");
  const [hot, setHot] = useState(true);
  const [lmp, setLmp] = useState<string | undefined>();
  const [cycle, setCycle] = useState("28");

  useEffect(() => {
    if (!member) return;
    if (member.height_cm) setHeight(String(member.height_cm));
    if (member.date_of_birth) setAge(String(ageInYears(member.date_of_birth)));
    if (member.sex === "male" || member.sex === "female") setSex(member.sex);
  }, [member]);
  useEffect(() => {
    const w = latestWeight.data?.[0];
    if (w) setWeight(String(w.value));
  }, [latestWeight.data]);

  const W = n(weight), H = n(height), A = n(age);
  const result = useMemo(() => {
    try {
      switch (kind) {
        case "bmi": return W && H ? bmi(W, H) : null;
        case "ibw": return H ? idealBodyWeight(H, sex) : null;
        case "energy": return W && H && A ? { bmr: bmr({ weightKg: W, heightCm: H, ageYears: A, sex }), tdee: tdee({ weightKg: W, heightCm: H, ageYears: A, sex }, activity), target: calorieTarget({ weightKg: W, heightCm: H, ageYears: A, sex }, activity, goal) } : null;
        case "water": return W ? waterIntakeMl(W, n(exercise) ?? 0, hot) : null;
        case "pregnancy": return lmp ? pregnancyDueDate(lmp, n(cycle) ?? 28) : null;
        default: return null;
      }
    } catch {
      return "error" as const;
    }
  }, [kind, W, H, A, sex, activity, goal, exercise, hot, lmp, cycle]);

  const needs = { weight: ["bmi", "energy", "water"], height: ["bmi", "ibw", "energy"], age: ["energy"], sex: ["ibw", "energy"] };

  return (
    <Screen title={t(TITLES[kind] ?? "calculators.title")}>
      {kind === "growth" ? <Growth /> : (
        <>
          {needs.sex.includes(kind) ? (
            <ChipGroup label={t("calculators.sex")} value={sex} onChange={(v) => setSex(v as "male" | "female")}
              options={[{ value: "female", label: t("sexes.female") }, { value: "male", label: t("sexes.male") }]} />
          ) : null}
          <View className="flex-row gap-2">
            {needs.weight.includes(kind) ? <View className="flex-1"><Input label={t("calculators.weight")} value={weight} onChangeText={setWeight} keyboardType="decimal-pad" /></View> : null}
            {needs.height.includes(kind) ? <View className="flex-1"><Input label={t("calculators.height")} value={height} onChangeText={setHeight} keyboardType="decimal-pad" /></View> : null}
            {needs.age.includes(kind) ? <View className="w-24"><Input label={t("calculators.age")} value={age} onChangeText={setAge} keyboardType="number-pad" /></View> : null}
          </View>
          {kind === "energy" ? (
            <>
              <ChipGroup label={t("calculators.activity")} value={activity} onChange={(v) => setActivity(v as ActivityLevel)}
                options={(Object.keys(ACTIVITY_FACTORS) as ActivityLevel[]).map((a) => ({ value: a, label: t(`calculators.activityLevels.${a}`) }))} />
              <ChipGroup label={t("calculators.goal")} value={goal} onChange={(v) => setGoal(v as WeightGoal)}
                options={(["lose", "maintain", "gain"] as const).map((g) => ({ value: g, label: t(`calculators.goals.${g}`) }))} />
            </>
          ) : null}
          {kind === "water" ? (
            <>
              <Input label={t("calculators.exercise")} value={exercise} onChangeText={setExercise} keyboardType="decimal-pad" />
              <ToggleRow label={t("calculators.hot")} value={hot} onChange={setHot} />
            </>
          ) : null}
          {kind === "pregnancy" ? (
            <>
              <DateField label={t("calculators.lmp")} value={lmp} onChange={setLmp} maximumDate={new Date()} />
              <Input label={t("calculators.cycle")} value={cycle} onChangeText={setCycle} keyboardType="number-pad" />
            </>
          ) : null}

          {result === "error" ? <Notice tone="warning">{t("validation.range")}</Notice> : null}
          {result && result !== "error" && kind === "bmi" && typeof result === "object" && "bmi" in result ? (
            <Result value={num(result.bmi)} label={t(`calculators.bmiCat.${result.category}`)} note={t("calculators.asianScale")} />
          ) : null}
          {typeof result === "number" && kind === "ibw" ? <Result value={`${num(result)} kg`} /> : null}
          {typeof result === "number" && kind === "water" ? <Result value={`${num(result / 1000)} L`} label={t("calculators.litres")} note={t("calculators.waterNote")} /> : null}
          {result && typeof result === "object" && "tdee" in result ? (
            <>
              <Result value={num(result.target, 0)} label={`${t("calculators.calories")} · ${t("calculators.kcal")}`} />
              <Card className="mt-2 flex-row justify-around">
                <View className="items-center"><Text variant="caption" tone="muted">{t("calculators.bmr")}</Text><Text weight="bold">{num(result.bmr, 0)}</Text></View>
                <View className="items-center"><Text variant="caption" tone="muted">TDEE</Text><Text weight="bold">{num(result.tdee, 0)}</Text></View>
              </Card>
            </>
          ) : null}
          {result && typeof result === "object" && "dueDate" in result ? (
            <Result value={date(result.dueDate)} label={t("calculators.dueDate")}
              note={`${t("calculators.weeks", { w: result.gestationalWeeks, d: result.gestationalDays })} · ${t("calculators.trimester", { n: result.trimester })}`} />
          ) : null}
        </>
      )}
      <Text variant="caption" tone="muted" className="mt-4">{t("calculators.disclaimer")}</Text>
      <Disclaimer />
    </Screen>
  );
}

/** Child growth: WHO LMS z-scores from the growth_reference table, using the active member's latest weight. */
function Growth() {
  const { t, num } = useT();
  const { member } = useActiveMember();
  const weights = useMetrics(member?.id, "weight");
  const w = weights.data?.[0];
  const months = member?.date_of_birth && w ? ageInMonths(member.date_of_birth, w.measured_at.slice(0, 10)) : null;
  const sex = member?.sex === "male" || member?.sex === "female" ? member.sex : null;
  const ref = useQuery({
    queryKey: ["growthRef", sex, months],
    enabled: months !== null && !!sex && months <= 60,
    queryFn: async () =>
      unwrap(await supabase.from("growth_reference").select("l, m, s").eq("indicator", "weight_for_age").eq("sex", sex!).eq("age_months", months!).maybeSingle()),
  });
  const z = ref.data && w ? lmsZScore(Number(w.value), Number(ref.data.l), Number(ref.data.m), Number(ref.data.s)) : null;

  return (
    <>
      <Notice tone="info">{t("calculators.growthNote")}</Notice>
      <Card className="mt-3">
        <Text weight="semibold">{member?.full_name}</Text>
        <Text tone="muted">
          {months !== null ? `${num(months, 0)} m` : "—"} · {w ? `${num(Number(w.value))} kg` : "—"}
        </Text>
      </Card>
      {z !== null ? (
        <Result value={`z = ${num(z, 2)}`} label={t(`calculators.growthBand.${growthBand(z)}`)} note="WHO weight-for-age" />
      ) : months !== null && sex && ref.isFetched && !ref.data ? (
        <View className="mt-3"><Notice tone="warning">{t("calculators.growthNoRef")}</Notice></View>
      ) : null}
    </>
  );
}
