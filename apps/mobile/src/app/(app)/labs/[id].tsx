import { fromBanglaDigits, type LabExplanation, type LabFlag } from "@medibox/shared";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useConfirmLab, useExplainLab, useLabReport, useLabTrend, type ResultEdit } from "@/api/labs";
import { useAccessLevel } from "@/api/members";
import { LineChart } from "@/components/LineChart";
import { Badge, Button, Card, Disclaimer, Divider, ErrorState, Input, LoadingState, Notice, Screen, SectionTitle, Text } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

const FLAG_TONE: Record<LabFlag, "success" | "warning" | "danger" | "neutral"> = {
  normal: "success", low: "warning", high: "warning", critical_low: "danger", critical_high: "danger", unknown: "neutral",
};
const num = (s: string) => {
  const v = fromBanglaDigits(s).trim();
  return v === "" || Number.isNaN(Number(v)) ? null : Number(v);
};

export default function LabDetail() {
  const { t, lang, date, num: fmt } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const report = useLabReport(id);
  const access = useAccessLevel(report.data?.family_member_id);
  const confirm = useConfirmLab();
  const explain = useExplainLab();
  const [edits, setEdits] = useState<Record<string, { value: string; low: string; high: string; unit: string; name: string }>>({});
  const [trendKey, setTrendKey] = useState<string | undefined>();
  const trend = useLabTrend(report.data?.family_member_id, trendKey);

  useEffect(() => {
    if (!report.data) return;
    setEdits(Object.fromEntries(report.data.lab_report_results.map((r) => [r.id, {
      value: r.value_numeric?.toString() ?? r.value_text ?? "", low: r.ref_low?.toString() ?? "", high: r.ref_high?.toString() ?? "",
      unit: r.unit ?? "", name: r.test_name,
    }])));
  }, [report.data]);

  if (report.isLoading) return <LoadingState />;
  if (report.error || !report.data) return <ErrorState error={report.error} onRetry={() => report.refetch()} />;
  const r = report.data;
  const confirmed = !!r.confirmed_at;
  const canEdit = (access.data ?? 0) >= 2;
  const ex = r.explanation as LabExplanation | null;

  const doConfirm = () => {
    const list: ResultEdit[] = r.lab_report_results.map((x) => {
      const e = edits[x.id]!;
      const n = num(e.value);
      return { id: x.id, test_name: e.name.trim() || x.test_name, value_numeric: n, value_text: n === null ? e.value || null : null, unit: e.unit || null, ref_low: num(e.low), ref_high: num(e.high) };
    });
    confirm.mutate({ reportId: r.id, edits: list, original: r.lab_report_results });
  };

  return (
    <Screen title={r.lab_name ?? t("recordTypes.lab_report")}
      footer={!confirmed && canEdit ? <Button title={t("labs.confirm")} size="lg" icon="checkmark-done" loading={confirm.isPending} onPress={doConfirm} /> : undefined}>
      <Text tone="muted">{r.report_date ? date(r.report_date) : ""}</Text>
      {!confirmed ? <View className="mt-3"><Notice tone="warning">{t("labs.reviewWarning")}</Notice></View> : null}
      {confirm.error ? <View className="mt-3"><Notice tone="danger">{t(errorKey(confirm.error))}</Notice></View> : null}

      <Card className="mt-4 py-1">
        {r.lab_report_results.map((x, i) => {
          const e = edits[x.id];
          return (
            <View key={x.id}>
              {i > 0 ? <Divider /> : null}
              {!confirmed && canEdit && e ? (
                <View className="py-3">
                  <View className="mb-1 flex-row items-center justify-between">
                    <Text weight="semibold" className="flex-1">{x.test_name}</Text>
                    {x.ai_confidence !== null && Number(x.ai_confidence) < 0.6 ? <Badge label={t("scanner.lowConfidence")} tone="warning" /> : null}
                  </View>
                  <View className="flex-row gap-2">
                    <View className="flex-1"><Input label={t("labs.value")} value={e.value} onChangeText={(v) => setEdits((s) => ({ ...s, [x.id]: { ...e, value: v } }))} /></View>
                    <View className="w-20"><Input label={t("labs.unit")} value={e.unit} onChangeText={(v) => setEdits((s) => ({ ...s, [x.id]: { ...e, unit: v } }))} /></View>
                  </View>
                  <View className="flex-row gap-2">
                    <View className="flex-1"><Input label={`${t("labs.range")} ↓`} value={e.low} keyboardType="decimal-pad" onChangeText={(v) => setEdits((s) => ({ ...s, [x.id]: { ...e, low: v } }))} /></View>
                    <View className="flex-1"><Input label={`${t("labs.range")} ↑`} value={e.high} keyboardType="decimal-pad" onChangeText={(v) => setEdits((s) => ({ ...s, [x.id]: { ...e, high: v } }))} /></View>
                  </View>
                </View>
              ) : (
                <Pressable accessibilityRole="button" onPress={() => setTrendKey(x.test_key ?? undefined)} className="min-h-[56px] flex-row items-center py-2">
                  <View className="flex-1">
                    <Text weight="semibold">{x.test_name}</Text>
                    <Text variant="caption" tone="muted">
                      {x.ref_low != null || x.ref_high != null ? `${t("labs.range")}: ${x.ref_low ?? ""}–${x.ref_high ?? ""} ${x.unit ?? ""}` : x.ref_text ?? ""}
                    </Text>
                  </View>
                  <View className="items-end">
                    <Text weight="bold">{x.value_numeric != null ? fmt(Number(x.value_numeric), 2) : x.value_text} <Text variant="caption" tone="muted">{x.unit ?? ""}</Text></Text>
                    <Badge label={t(`labs.flag.${x.flag}`)} tone={FLAG_TONE[x.flag]} />
                  </View>
                </Pressable>
              )}
            </View>
          );
        })}
      </Card>

      {trendKey && (trend.data?.length ?? 0) > 1 ? (
        <>
          <SectionTitle title={`${t("labs.history")}: ${trendKey}`} />
          <Card>
            <LineChart band={{ low: trend.data![0]!.ref_low, high: trend.data![0]!.ref_high }}
              points={trend.data!.filter((p) => p.report_date && p.value != null).map((p) => ({ x: new Date(p.report_date!).getTime(), y: Number(p.value) }))} />
          </Card>
        </>
      ) : null}

      {confirmed ? (
        <>
          <SectionTitle title={t("labs.explain")} />
          {ex ? (
            <Card>
              <Badge label={t("common.aiGenerated")} tone="brand" icon="sparkles" />
              {ex.urgent_attention ? <View className="mt-3"><Notice tone="danger">{t("labs.urgentAttention")}</Notice></View> : null}
              <Text className="mt-3">{lang === "bn" ? ex.summary_bn : ex.summary_en}</Text>
              {ex.items.map((it) => (
                <View key={it.test_name} className="mt-3">
                  <Text weight="semibold">{it.test_name}</Text>
                  <Text tone="muted">{lang === "bn" ? it.explanation_bn : it.explanation_en}</Text>
                </View>
              ))}
              <Text variant="heading" className="mt-4">{t("labs.questions")}</Text>
              {(lang === "bn" ? ex.questions_for_doctor_bn : ex.questions_for_doctor_en).map((q) => <Text key={q} className="mt-1">{`•  ${q}`}</Text>)}
            </Card>
          ) : (
            <>
              {explain.error ? <Notice tone="danger">{t(errorKey(explain.error))}</Notice> : null}
              <Button title={explain.isPending ? t("labs.explaining") : t("labs.explain")} icon="sparkles-outline" variant="teal" className="mt-2"
                loading={explain.isPending} onPress={() => explain.mutate(r.id)} />
            </>
          )}
        </>
      ) : null}
      <Disclaimer />
    </Screen>
  );
}
