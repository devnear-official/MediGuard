import { adherence, expiryState, localDateIso, predictRefill } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { useAccessLevel } from "@/api/members";
import { toScheduleLike, useDeleteMedication, useDoseLogs, useMedication, useUpdateMedication } from "@/api/medications";
import { Badge, Button, Card, Divider, ErrorState, Input, ListRow, LoadingState, Screen, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function MedicationDetail() {
  const { t, date, time, num } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const med = useMedication(id);
  const access = useAccessLevel(med.data?.family_member_id);
  const update = useUpdateMedication();
  const del = useDeleteMedication();
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const logs = useDoseLogs(med.data?.family_member_id, since, new Date().toISOString());
  const [stock, setStock] = useState("");

  if (med.isLoading) return <LoadingState />;
  if (med.error || !med.data) return <ErrorState error={med.error} onRetry={() => med.refetch()} />;
  const m = med.data;
  const canEdit = (access.data ?? 0) >= 2;
  const today = localDateIso(new Date(), "Asia/Dhaka");
  const refill = predictRefill(m.stock_quantity, Number(m.dose_amount), m.medication_schedules.map(toScheduleLike), today, m.refill_threshold_days);
  const exp = expiryState(m.expiry_date, today);
  const myLogs = (logs.data ?? []).filter((l) => l.medication_id === m.id).reverse();
  const adh = adherence(myLogs.map((l) => ({ status: l.status })));
  const sched = m.medication_schedules[0];

  return (
    <Screen title={m.name}>
      <Card>
        <Text variant="title">{m.name}{m.strength ? ` ${m.strength}` : ""}</Text>
        {m.generic_name ? <Text tone="muted">{m.generic_name}</Text> : null}
        <View className="mt-2 flex-row flex-wrap gap-2">
          <Badge label={t(`medStatus.${m.status}`)} tone={m.status === "active" ? "success" : "neutral"} />
          {exp === "expired" ? <Badge label={t("medicines.expired")} tone="danger" /> : exp === "expiring_soon" ? <Badge label={t("medicines.expiringSoon")} tone="warning" /> : null}
        </View>
        <Divider />
        <ListRow icon="medical-outline" title={`${num(Number(m.dose_amount))} ${m.dose_unit}`} subtitle={m.instructions ?? undefined} />
        {sched ? (
          <ListRow icon="alarm-outline" title={t(`frequency.${sched.frequency}`)}
            subtitle={sched.times.map((x) => time(x.slice(0, 5))).join(" · ") || t("medicines.noSchedule")} />
        ) : null}
        <ListRow icon="calendar-outline" title={`${date(m.start_date)}${m.end_date ? ` → ${date(m.end_date)}` : ""}`} />
      </Card>

      <SectionTitle title={t("medicines.stock")} />
      <Card>
        {m.stock_quantity !== null ? (
          <Text variant="heading" tone={refill.needsRefill ? "warning" : "default"}>
            {num(Number(m.stock_quantity))} {m.dose_unit}
            {refill.daysRemaining !== null ? ` · ${t("medicines.daysLeft", { n: refill.daysRemaining })}` : ""}
          </Text>
        ) : <Text tone="muted">—</Text>}
        {refill.runOutDate ? <Text variant="caption" tone="muted">{t("medicines.runsOut", { date: date(refill.runOutDate) })}</Text> : null}
        {m.expiry_date ? <Text variant="caption" tone="muted">{`${t("medicines.expiry")}: ${date(m.expiry_date)}`}</Text> : null}
        {canEdit ? (
          <View className="mt-3 flex-row items-end gap-2">
            <View className="flex-1"><Input label={t("medicines.stock")} value={stock} onChangeText={setStock} keyboardType="decimal-pad" /></View>
            <Button title={t("common.save")} className="mb-4" disabled={!stock || Number.isNaN(Number(stock))} loading={update.isPending}
              onPress={() => update.mutate({ id: m.id, patch: { stock_quantity: Number(stock) } }, { onSuccess: () => setStock("") })} />
          </View>
        ) : null}
      </Card>

      <SectionTitle title={`${t("medicines.history")}${adh !== null ? ` · ${num(adh, 0)}%` : ""}`} />
      <Card className="py-1">
        {myLogs.length ? myLogs.slice(0, 20).map((l, i) => (
          <View key={l.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow title={`${date(l.scheduled_for)} · ${time(new Date(l.scheduled_for).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit" }))}`}
              right={<Badge label={t(`medicines.${l.status}`)} tone={l.status === "taken" ? "success" : l.status === "skipped" ? "neutral" : "danger"} />} />
          </View>
        )) : <Text tone="muted" className="py-3">{t("common.none")}</Text>}
      </Card>

      {canEdit ? (
        <View className="mt-6 gap-2">
          {m.status === "active" ? (
            <>
              <Button title={t("medicines.pause")} variant="outline" icon="pause" onPress={() => update.mutate({ id: m.id, patch: { status: "paused" } })} />
              <Button title={t("medicines.complete")} variant="secondary" icon="checkmark-done" onPress={() => update.mutate({ id: m.id, patch: { status: "completed" } })} />
            </>
          ) : (
            <Button title={t("medicines.resume")} variant="secondary" icon="play" onPress={() => update.mutate({ id: m.id, patch: { status: "active" } })} />
          )}
          {(access.data ?? 0) >= 3 ? (
            <Button title={t("common.delete")} variant="danger" icon="trash-outline" onPress={() =>
              Alert.alert(t("common.delete"), m.name, [
                { text: t("common.cancel"), style: "cancel" },
                { text: t("common.delete"), style: "destructive", onPress: async () => { await del.mutateAsync(m.id); router.back(); } },
              ])} />
          ) : null}
        </View>
      ) : null}
    </Screen>
  );
}
