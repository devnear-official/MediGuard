import Ionicons from "@expo/vector-icons/Ionicons";
import { dosePatternToTimes, fromBanglaDigits, translate } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { checkSafety } from "@/api/medications";
import { useConfirmPrescription, usePrescription, type ConfirmItem } from "@/api/records";
import {
  Badge, Button, Card, ChipGroup, DateField, Disclaimer, ErrorState, IconButton, Input, LoadingState, Notice, Screen, Text, ToggleRow,
} from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";
import { colors } from "@/theme/tokens";

interface EditItem {
  key: string;
  medicine_name: string;
  catalog_id: string | null;
  strength: string;
  dosage_form: string;
  dose_pattern: string;
  timing: string | null;
  duration: string;
  instructions: string;
  ai_confidence: number | null;
  create_medication: boolean;
}

const PATTERN = /^\d+(\.\d+)?(\+\d+(\.\d+)?){2,3}$/;
let seq = 0;
const blankItem = (): EditItem => ({
  key: `n${seq++}`, medicine_name: "", catalog_id: null, strength: "", dosage_form: "", dose_pattern: "", timing: "after_meal",
  duration: "", instructions: "", ai_confidence: null, create_medication: true,
});

/** Step 2: the user verifies every AI-extracted item. Nothing is saved as a medication until they confirm. */
export default function ReviewPrescription() {
  const { t, lang } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const rx = usePrescription(id);
  const confirm = useConfirmPrescription();
  const doseSlots = useAppStore((s) => s.doseSlots);
  const [items, setItems] = useState<EditItem[]>([]);
  const [doctor, setDoctor] = useState("");
  const [issued, setIssued] = useState<string | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!rx.data) return;
    setDoctor(rx.data.doctor_name ?? "");
    setIssued(rx.data.issued_date ?? undefined);
    const src = rx.data.prescription_items ?? [];
    setItems(src.length ? src.map((i) => ({
      key: i.id, medicine_name: i.medicine_name, catalog_id: i.catalog_id, strength: i.strength ?? "", dosage_form: i.dosage_form ?? "",
      dose_pattern: i.dose_pattern ?? "", timing: i.timing, duration: i.duration_days ? String(i.duration_days) : "",
      instructions: i.instructions ?? i.frequency_text ?? "", ai_confidence: i.ai_confidence, create_medication: true,
    })) : [blankItem()]);
  }, [rx.data]);

  if (rx.isLoading) return <LoadingState />;
  if (rx.error || !rx.data) return <ErrorState error={rx.error} onRetry={() => rx.refetch()} />;
  const confirmed = rx.data.extraction_status === "confirmed";

  const update = (key: string, patch: Partial<EditItem>) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  const validate = () => {
    const e: Record<string, string> = {};
    items.forEach((i) => {
      if (!i.medicine_name.trim()) e[`${i.key}.name`] = "validation.required";
      const p = fromBanglaDigits(i.dose_pattern.trim());
      if (p && !PATTERN.test(p)) e[`${i.key}.pattern`] = "validation.dosePattern";
      if (i.create_medication && !p) e[`${i.key}.pattern`] = "validation.dosePattern";
      const d = fromBanglaDigits(i.duration.trim());
      if (d && !(Number(d) >= 1 && Number(d) <= 3650)) e[`${i.key}.duration`] = "validation.range";
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    const payload: ConfirmItem[] = items.map((i) => {
      const pattern = fromBanglaDigits(i.dose_pattern.trim());
      return {
        medicine_name: i.medicine_name.trim(), catalog_id: i.catalog_id, strength: i.strength || null, dosage_form: i.dosage_form || null,
        dose_pattern: pattern || null, timing: i.timing, duration_days: i.duration ? Number(fromBanglaDigits(i.duration)) : null,
        instructions: [i.timing ? translate(lang, `timing.${i.timing}`) : null, i.instructions || null].filter(Boolean).join(" · ") || null,
        ai_confidence: i.ai_confidence, create_medication: i.create_medication,
        times: i.create_medication && pattern ? dosePatternToTimes(pattern, doseSlots) : [],
        dose_amount: pattern ? Math.max(...pattern.split("+").map(Number)) || 1 : 1,
      };
    });

    // Safety check (allergies / known interactions) before creating reminders.
    const warnings: string[] = [];
    for (const it of payload.filter((p) => p.create_medication)) {
      try {
        const s = await checkSafety(rx.data!.family_member_id, it.medicine_name, null);
        s.allergy_matches.forEach((a) => warnings.push(`• ${it.medicine_name}: ${t("medicines.allergyWarning", { member: "", allergen: a.allergen }).trim()}`));
        s.interactions.forEach((x) => warnings.push(`• ${it.medicine_name}: ${t("medicines.interactionWarning", { med: x.with_medication })}`));
      } catch { /* advisory only */ }
    }
    const doSave = async () => {
      await confirm.mutateAsync({ id, doctor_name: doctor || null, issued_date: issued ?? null, items: payload });
      Alert.alert(t("scanner.saved"));
      router.dismissTo("/(app)/(tabs)/medicines");
    };
    if (warnings.length) {
      Alert.alert(t("medicines.safetyTitle"), warnings.join("\n"), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("medicines.addAnyway"), style: "destructive", onPress: () => { doSave(); } },
      ]);
    } else await doSave();
  };

  return (
    <Screen
      title={t("scanner.reviewTitle")}
      footer={!confirmed ? <Button title={t("scanner.confirmSave")} size="lg" icon="checkmark-done" loading={confirm.isPending} onPress={save} /> : undefined}
    >
      <Notice tone="warning">{t("scanner.reviewWarning")}</Notice>
      {confirm.error ? <View className="mt-3"><Notice tone="danger">{t(errorKey(confirm.error))}</Notice></View> : null}
      {confirmed ? <View className="mt-3"><Notice tone="success">{t("scanner.saved")}</Notice></View> : null}

      <Card className="mt-4">
        <Input label={t("scanner.doctor")} value={doctor} onChangeText={setDoctor} optional />
        <DateField label={t("scanner.issued")} value={issued} onChange={setIssued} optional maximumDate={new Date()} />
        {rx.data.advice ? <Text variant="caption" tone="muted">{rx.data.advice}</Text> : null}
      </Card>

      {items.map((i, idx) => {
        const low = i.ai_confidence !== null && i.ai_confidence < 0.6;
        return (
          <Card key={i.key} className={`mt-3 ${low ? "border-warning-600" : ""}`}>
            <View className="mb-2 flex-row items-center">
              <View className="mr-2 h-7 w-7 items-center justify-center rounded-full bg-brand-50">
                <Text variant="caption" weight="bold" tone="brand">{idx + 1}</Text>
              </View>
              <View className="flex-1 flex-row flex-wrap gap-1">
                {low ? <Badge label={t("scanner.lowConfidence")} tone="warning" icon="eye-outline" /> : null}
                {i.catalog_id ? <Badge label={t("scanner.suggested")} tone="teal" icon="checkmark" /> : null}
              </View>
              <IconButton icon="trash-outline" label={t("common.delete")} onPress={() => setItems((l) => l.filter((x) => x.key !== i.key))} />
            </View>
            <Input label={t("scanner.medicine")} value={i.medicine_name} onChangeText={(v) => update(i.key, { medicine_name: v, catalog_id: null })} error={errors[`${i.key}.name`]} />
            <View className="flex-row gap-2">
              <View className="flex-1"><Input label={t("scanner.strength")} value={i.strength} onChangeText={(v) => update(i.key, { strength: v })} placeholder="500 mg" /></View>
              <View className="w-24"><Input label={t("scanner.duration")} value={i.duration} onChangeText={(v) => update(i.key, { duration: v })} keyboardType="number-pad" error={errors[`${i.key}.duration`]} /></View>
            </View>
            <Input label={t("scanner.pattern")} value={i.dose_pattern} onChangeText={(v) => update(i.key, { dose_pattern: v })} placeholder="1+0+1" keyboardType="numbers-and-punctuation" error={errors[`${i.key}.pattern`]} />
            <ChipGroup label={t("scanner.timing")} value={i.timing} onChange={(v) => update(i.key, { timing: v as string })}
              options={(["before_meal", "after_meal", "with_meal", "any"] as const).map((x) => ({ value: x, label: t(`timing.${x}`) }))} />
            <Input label={t("scanner.instructions")} value={i.instructions} onChangeText={(v) => update(i.key, { instructions: v })} optional />
            <ToggleRow label={t("scanner.createSchedule")} value={i.create_medication} onChange={(v) => update(i.key, { create_medication: v })} />
          </Card>
        );
      })}

      {!confirmed ? (
        <Button title={t("scanner.addItem")} icon="add" variant="outline" className="mt-3" onPress={() => setItems((l) => [...l, blankItem()])} />
      ) : null}
      <View className="mt-3 flex-row items-center">
        <Ionicons name="information-circle-outline" size={16} color={colors.ink[400]} />
        <Text variant="caption" tone="muted" className="ml-1 flex-1">{t("common.aiGenerated")}</Text>
      </View>
      <Disclaimer />
    </Screen>
  );
}
