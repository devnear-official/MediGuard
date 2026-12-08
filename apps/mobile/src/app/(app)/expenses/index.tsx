import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@medibox/shared";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useMembers } from "@/api/members";
import { useExpenses, useMonthlyExpenses } from "@/api/misc";
import { Button, Card, ChipGroup, Divider, EmptyState, ErrorState, ListRow, LoadingState, Screen, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";

const BAR: Record<ExpenseCategory, string> = {
  medicine: "bg-teal-500", doctor_fee: "bg-brand-500", hospital: "bg-danger-600", diagnostic: "bg-warning-600", other: "bg-ink-400",
};

export default function Expenses() {
  const { t, taka, date, lang } = useT();
  const members = useMembers();
  const [memberId, setMemberId] = useState<string | null>(null);
  const list = useExpenses(memberId);
  const monthly = useMonthlyExpenses(memberId);

  const byMonth = new Map<string, Record<string, number>>();
  for (const r of monthly.data ?? []) {
    if (!r.month || !r.category) continue;
    const m = byMonth.get(r.month) ?? {};
    m[r.category] = Number(r.total ?? 0);
    byMonth.set(r.month, m);
  }
  const months = [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b));
  const totals = months.map(([, v]) => Object.values(v).reduce((a, b) => a + b, 0));
  const max = Math.max(1, ...totals);
  const thisMonth = totals[totals.length - 1] ?? 0;
  const monthLabel = (iso: string) => new Date(iso).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { month: "short" });

  return (
    <Screen title={t("expenses.title")} refreshing={list.isRefetching} onRefresh={() => { list.refetch(); monthly.refetch(); }}>
      <ChipGroup value={memberId ?? "all"} onChange={(v) => setMemberId(v === "all" ? null : (v as string))}
        options={[{ value: "all", label: t("common.all") }, ...(members.data ?? []).map((m) => ({ value: m.id, label: m.full_name.split(" ")[0] ?? m.full_name }))]} />
      <Card>
        <Text variant="caption" tone="muted">{t("expenses.thisMonth")}</Text>
        <Text variant="display" tone="brand">{taka(thisMonth)}</Text>
        {months.length ? (
          <View className="mt-4 h-36 flex-row items-end justify-between" accessibilityLabel={t("expenses.lastMonths")}>
            {months.map(([m, cats], i) => (
              <View key={m} className="flex-1 items-center">
                <View className="w-7 justify-end overflow-hidden rounded-md" style={{ height: Math.max(4, (totals[i]! / max) * 112) }}>
                  {EXPENSE_CATEGORIES.filter((c) => cats[c]).map((c) => (
                    <View key={c} className={BAR[c]} style={{ height: `${(cats[c]! / totals[i]!) * 100}%` }} />
                  ))}
                </View>
                <Text variant="caption" tone="muted" className="mt-1">{monthLabel(m)}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <View className="mt-3 flex-row flex-wrap gap-3">
          {EXPENSE_CATEGORIES.map((c) => (
            <View key={c} className="flex-row items-center"><View className={`mr-1 h-2.5 w-2.5 rounded-full ${BAR[c]}`} /><Text variant="caption">{t(`expenses.categories.${c}`)}</Text></View>
          ))}
        </View>
      </Card>
      <Button title={t("expenses.add")} icon="add" className="mt-4" onPress={() => router.push({ pathname: "/(app)/expenses/new", params: memberId ? { member: memberId } : {} })} />
      <SectionTitle title={t("medicines.history")} />
      {list.isLoading ? <LoadingState /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : !list.data?.length ? (
        <EmptyState icon="cash-outline" title={t("expenses.empty")} />
      ) : (
        <Card className="py-1">
          {list.data.map((e, i) => (
            <View key={e.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow title={`${taka(Number(e.amount))} · ${t(`expenses.categories.${e.category}`)}`}
                subtitle={[date(e.expense_date), (e.family_members as unknown as { full_name: string } | null)?.full_name, e.vendor, e.description].filter(Boolean).join(" · ")} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
