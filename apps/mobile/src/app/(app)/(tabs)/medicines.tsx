import Ionicons from "@expo/vector-icons/Ionicons";
import { expiryState, localDateIso, predictRefill } from "@medibox/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccessLevel, useActiveMember } from "@/api/members";
import { toScheduleLike, useMedications, useTodayDoses } from "@/api/medications";
import { DoseCard } from "@/components/DoseCard";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, OfflineBanner, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

export default function Medicines() {
  const { t } = useT();
  const { member } = useActiveMember();
  const access = useAccessLevel(member?.id);
  const canEdit = (access.data ?? 0) >= 2;
  const [tab, setTab] = useState<"today" | "list">("today");
  const today = useTodayDoses(member?.id);
  const meds = useMedications(member?.id, "all");
  const todayIso = localDateIso(new Date(), "Asia/Dhaka");

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-surface">
      <OfflineBanner />
      <ScrollView
        contentContainerClassName="px-4 pb-10 pt-3"
        refreshControl={<RefreshControl refreshing={meds.isRefetching} onRefresh={() => { meds.refetch(); today.refetch(); }} tintColor={colors.brand[700]} />}
      >
        <View className="mb-3 flex-row items-center justify-between">
          <Text variant="title">{t("medicines.title")}</Text>
          <View className="flex-row gap-2">
            <Button title={t("common.search")} size="sm" variant="outline" icon="search" onPress={() => router.push("/(app)/medicines/search")} />
            {canEdit ? <Button title={t("common.add")} size="sm" icon="add" onPress={() => router.push("/(app)/medicines/new")} /> : null}
          </View>
        </View>
        <MemberSwitcher />

        <View className="mt-4 flex-row rounded-xl bg-line/60 p-1" accessibilityRole="tablist">
          {(["today", "list"] as const).map((k) => (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
              className={`min-h-[42px] flex-1 items-center justify-center rounded-lg ${tab === k ? "bg-card" : ""}`}>
              <Text variant="label" weight={tab === k ? "semibold" : "medium"} tone={tab === k ? "brand" : "muted"}>
                {k === "today" ? t("medicines.today") : t("medicines.list")}
              </Text>
            </Pressable>
          ))}
        </View>

        <View className="mt-4">
          {tab === "today" ? (
            today.isLoading && !today.doses.length ? <LoadingState /> : today.error && !today.doses.length ? (
              <ErrorState error={today.error} onRetry={today.refetch} />
            ) : today.doses.length === 0 ? (
              <EmptyState icon="medkit-outline" title={t("home.noDoses")} body={t("medicines.emptyBody")}
                action={canEdit ? t("medicines.add") : undefined} onAction={() => router.push("/(app)/medicines/new")} />
            ) : (
              today.doses.map((d) => <DoseCard key={`${d.medicationId}${d.at.getTime()}`} dose={d} canEdit={canEdit} />)
            )
          ) : meds.isLoading && !meds.data ? <LoadingState /> : meds.error && !meds.data ? (
            <ErrorState error={meds.error} onRetry={() => meds.refetch()} />
          ) : !meds.data?.length ? (
            <EmptyState icon="medkit-outline" title={t("medicines.empty")} body={t("medicines.emptyBody")}
              action={canEdit ? t("medicines.add") : undefined} onAction={() => router.push("/(app)/medicines/new")} />
          ) : (
            meds.data.map((m) => {
              const refill = predictRefill(m.stock_quantity, Number(m.dose_amount), m.medication_schedules.map(toScheduleLike), todayIso, m.refill_threshold_days);
              const exp = expiryState(m.expiry_date, todayIso);
              return (
                <Pressable key={m.id} accessibilityRole="button" onPress={() => router.push(`/(app)/medicines/${m.id}`)}
                  className={`mb-2 rounded-2xl border border-line bg-card p-3 active:bg-surface ${m.status !== "active" ? "opacity-60" : ""}`}>
                  <View className="flex-row items-center">
                    <View className="mr-3 h-11 w-11 items-center justify-center rounded-xl bg-teal-50">
                      <Ionicons name="medical" size={20} color={colors.teal[600]} />
                    </View>
                    <View className="flex-1">
                      <Text weight="semibold" numberOfLines={1}>{m.name}{m.strength ? ` ${m.strength}` : ""}</Text>
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        {m.medication_schedules[0] ? t(`frequency.${m.medication_schedules[0].frequency}`) : ""}
                        {m.medication_schedules[0]?.times.length ? ` · ${m.medication_schedules[0].times.length}×` : ""}
                      </Text>
                    </View>
                    {m.status !== "active" ? <Badge label={t(`medStatus.${m.status}`)} /> : null}
                  </View>
                  {m.status === "active" && (refill.needsRefill || exp === "expired" || exp === "expiring_soon") ? (
                    <View className="mt-2 flex-row flex-wrap gap-2">
                      {refill.needsRefill ? <Badge label={t("medicines.daysLeft", { n: refill.daysRemaining ?? 0 })} tone="warning" icon="alert-circle" /> : null}
                      {exp === "expired" ? <Badge label={t("medicines.expired")} tone="danger" /> : exp === "expiring_soon" ? <Badge label={t("medicines.expiringSoon")} tone="warning" /> : null}
                    </View>
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>

        {canEdit ? (
          <Card className="mt-4 flex-row items-center">
            <Ionicons name="scan" size={22} color={colors.brand[700]} />
            <Text variant="label" className="ml-3 flex-1">{t("scanner.intro")}</Text>
            <Button title={t("home.scanRx")} size="sm" variant="secondary" onPress={() => router.push("/(app)/scan")} />
          </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
