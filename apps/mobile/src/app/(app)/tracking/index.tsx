import { METRIC_TYPES, METRIC_UNITS, type MetricType } from "@medibox/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useActiveMember } from "@/api/members";
import { useGoals, useMetrics, useSetGoal } from "@/api/misc";
import { LineChart } from "@/components/LineChart";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Button, Card, ChipGroup, Divider, EmptyState, ErrorState, Input, ListRow, LoadingState, Screen, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function Tracking() {
  const { t, num, date } = useT();
  const { member } = useActiveMember();
  const [type, setType] = useState<MetricType>("blood_pressure");
  const metrics = useMetrics(member?.id, type);
  const goals = useGoals(member?.id);
  const setGoal = useSetGoal();
  const [target, setTarget] = useState("");
  const goal = goals.data?.find((g) => g.metric_type === type);
  const rows = metrics.data ?? [];
  const latest = rows[0];
  const fmt = (v: number, v2: number | null) => (v2 != null ? `${num(v, 0)}/${num(v2, 0)}` : num(v));

  return (
    <Screen title={t("tracking.title")} refreshing={metrics.isRefetching} onRefresh={() => { metrics.refetch(); }}>
      <MemberSwitcher />
      <View className="mt-4">
        <ChipGroup value={type} onChange={(v) => setType(v as MetricType)} options={METRIC_TYPES.map((m) => ({ value: m, label: t(`metrics.${m}`) }))} />
      </View>
      <Button title={t("tracking.add")} icon="add" onPress={() => router.push({ pathname: "/(app)/tracking/add", params: { type } })} />

      {metrics.isLoading ? <LoadingState /> : metrics.error ? <ErrorState error={metrics.error} onRetry={() => metrics.refetch()} /> : rows.length === 0 ? (
        <EmptyState icon="pulse-outline" title={t("tracking.empty")} />
      ) : (
        <>
          <Card className="mt-4">
            <Text variant="caption" tone="muted">{t("tracking.latest")}</Text>
            <Text variant="display" tone="brand">
              {fmt(Number(latest!.value), latest!.value2 != null ? Number(latest!.value2) : null)}
              <Text tone="muted"> {METRIC_UNITS[type]}</Text>
            </Text>
            <Text variant="caption" tone="muted">{date(latest!.measured_at)}</Text>
            {rows.length > 1 ? (
              <View className="mt-3">
                <LineChart unit={METRIC_UNITS[type]}
                  band={goal ? { low: Number(goal.target_value) * 0.98, high: Number(goal.target_value) * 1.02 } : undefined}
                  points={rows.slice(0, 60).map((r) => ({ x: new Date(r.measured_at).getTime(), y: Number(r.value), y2: r.value2 != null ? Number(r.value2) : null }))} />
              </View>
            ) : null}
          </Card>

          <SectionTitle title={t("medicines.history")} />
          <Card className="py-1">
            {rows.slice(0, 30).map((r, i) => (
              <View key={r.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow title={`${fmt(Number(r.value), r.value2 != null ? Number(r.value2) : null)} ${r.unit}`}
                  subtitle={`${date(r.measured_at)}${r.context ? ` · ${t(`tracking.contexts.${r.context}`)}` : ""}${r.note ? ` · ${r.note}` : ""}`} />
              </View>
            ))}
          </Card>
        </>
      )}

      {type !== "blood_pressure" ? (
        <>
          <SectionTitle title={t("tracking.goal")} />
          <Card>
            {goal ? <Text weight="semibold" className="mb-2">{`${t("tracking.target")}: ${num(Number(goal.target_value))} ${METRIC_UNITS[type]}`}</Text> : null}
            <View className="flex-row items-end gap-2">
              <View className="flex-1"><Input label={t("tracking.target")} value={target} onChangeText={setTarget} keyboardType="decimal-pad" /></View>
              <Button title={t("tracking.setGoal")} className="mb-4" disabled={!Number(target) || !member} loading={setGoal.isPending}
                onPress={() => setGoal.mutate({ memberId: member!.id, type, target: Number(target) }, { onSuccess: () => setTarget("") })} />
            </View>
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
