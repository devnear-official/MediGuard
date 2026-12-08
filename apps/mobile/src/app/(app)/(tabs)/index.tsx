import Ionicons from "@expo/vector-icons/Ionicons";
import { adherence, localDateIso, predictRefill } from "@medibox/shared";
import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAccessLevel, useActiveMember } from "@/api/members";
import { toScheduleLike, useDoseLogs, useMedications, useTodayDoses } from "@/api/medications";
import { useProfile, useUnreadCount, useUpcomingAppointments } from "@/api/misc";
import { DoseCard } from "@/components/DoseCard";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Card, Disclaimer, ErrorState, LoadingState, OfflineBanner, SectionTitle, Text, type IconName } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { ScrollView, RefreshControl } from "react-native";

const ACTIONS: { icon: IconName; label: "home.scanRx" | "home.addRecord" | "home.askAi" | "home.emergencyId"; href: Href; tone: string }[] = [
  { icon: "scan", label: "home.scanRx", href: "/(app)/scan", tone: "bg-brand-700" },
  { icon: "cloud-upload", label: "home.addRecord", href: "/(app)/records/new", tone: "bg-teal-600" },
  { icon: "chatbubble-ellipses", label: "home.askAi", href: "/(app)/assistant", tone: "bg-brand-500" },
  { icon: "qr-code", label: "home.emergencyId", href: "/(app)/emergency", tone: "bg-danger-600" },
];

function greetingKey(): "home.greetingMorning" | "home.greetingAfternoon" | "home.greetingEvening" {
  const h = new Date().getHours();
  return h < 12 ? "home.greetingMorning" : h < 17 ? "home.greetingAfternoon" : "home.greetingEvening";
}

export default function Home() {
  const { t, num, date } = useT();
  const profile = useProfile();
  const { member, isLoading, error, refetch } = useActiveMember();
  const access = useAccessLevel(member?.id);
  const today = useTodayDoses(member?.id);
  const meds = useMedications(member?.id, "active");
  const appts = useUpcomingAppointments(member?.id);
  const unread = useUnreadCount();
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const weekLogs = useDoseLogs(member?.id, weekAgo, new Date().toISOString());

  const todayIso = localDateIso(new Date(), "Asia/Dhaka");
  const refills = (meds.data ?? [])
    .map((m) => ({ m, p: predictRefill(m.stock_quantity, Number(m.dose_amount), m.medication_schedules.map(toScheduleLike), todayIso, m.refill_threshold_days) }))
    .filter((x) => x.p.needsRefill);
  const adh = adherence((weekLogs.data ?? []).map((l) => ({ status: l.status })));
  const pending = today.doses.filter((d) => d.status === "pending" || d.status === "due");
  const firstName = (profile.data?.full_name ?? "").split(" ")[0];

  const refreshing = today.isLoading && !!meds.data;
  const onRefresh = () => { refetch(); today.refetch(); appts.refetch(); weekLogs.refetch(); };

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-surface">
      <OfflineBanner />
      <ScrollView contentContainerClassName="px-4 pb-10" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand[700]} />}>
        <View className="mb-4 mt-3 flex-row items-center justify-between">
          <View className="flex-1">
            <Text variant="caption" tone="muted">{t(greetingKey())}</Text>
            <Text variant="title" numberOfLines={1}>{firstName || t("app.name")}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t("notifications.title")} onPress={() => router.push("/(app)/notifications")}
            className="h-12 w-12 items-center justify-center rounded-full border border-line bg-card">
            <Ionicons name="notifications-outline" size={22} color={colors.ink[700]} />
            {unread > 0 ? <View className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-danger-600" /> : null}
          </Pressable>
        </View>

        {isLoading && !member ? <LoadingState /> : error && !member ? <ErrorState error={error} onRetry={refetch} /> : (
          <>
            <MemberSwitcher />

            <View className="mt-4 flex-row flex-wrap justify-between gap-y-3">
              {ACTIONS.map((a) => (
                <Pressable key={a.label} accessibilityRole="button" onPress={() => router.push(a.href)}
                  className="w-[48.5%] min-h-[88px] justify-between rounded-2xl border border-line bg-card p-3 active:bg-surface">
                  <View className={`h-10 w-10 items-center justify-center rounded-xl ${a.tone}`}>
                    <Ionicons name={a.icon} size={20} color="#fff" />
                  </View>
                  <Text variant="label" weight="semibold" className="mt-2">{t(a.label)}</Text>
                </Pressable>
              ))}
            </View>

            <SectionTitle title={t("home.todaysDoses")} action={t("common.seeAll")} onAction={() => router.push("/(app)/(tabs)/medicines")} />
            {today.isLoading && !today.doses.length ? <LoadingState /> : today.doses.length === 0 ? (
              <Card><Text tone="muted">{t("home.noDoses")}</Text></Card>
            ) : pending.length === 0 ? (
              <Card className="flex-row items-center bg-success-50">
                <Ionicons name="checkmark-done-circle" size={26} color={colors.success[600]} />
                <Text weight="semibold" tone="success" className="ml-2">{t("home.allDone")}</Text>
              </Card>
            ) : (
              pending.slice(0, 4).map((d) => <DoseCard key={`${d.medicationId}${d.at.getTime()}`} dose={d} canEdit={(access.data ?? 0) >= 2} />)
            )}

            {adh !== null ? (
              <Card className="mt-2 flex-row items-center">
                <View className="flex-1">
                  <Text variant="caption" tone="muted">{t("home.adherence")}</Text>
                  <Text variant="title" tone={adh >= 80 ? "success" : adh >= 50 ? "warning" : "danger"}>{num(adh, 0)}%</Text>
                </View>
                <View className="h-2 w-1/2 overflow-hidden rounded-full bg-line">
                  <View className={`h-2 ${adh >= 80 ? "bg-success-600" : adh >= 50 ? "bg-warning-600" : "bg-danger-600"}`} style={{ width: `${adh}%` }} />
                </View>
              </Card>
            ) : null}

            {refills.length ? (
              <>
                <SectionTitle title={t("home.refillSoon")} />
                {refills.map(({ m, p }) => (
                  <Pressable key={m.id} accessibilityRole="button" onPress={() => router.push(`/(app)/medicines/${m.id}`)}
                    className="mb-2 flex-row items-center rounded-2xl border border-warning-50 bg-warning-50 p-3">
                    <Ionicons name="alert-circle" size={22} color={colors.warning[600]} />
                    <Text weight="semibold" className="ml-2 flex-1" numberOfLines={1}>{m.name}</Text>
                    <Text variant="label" tone="warning">{t("medicines.daysLeft", { n: p.daysRemaining ?? 0 })}</Text>
                  </Pressable>
                ))}
              </>
            ) : null}

            {appts.data?.length ? (
              <>
                <SectionTitle title={t("home.upcoming")} action={t("common.seeAll")} onAction={() => router.push("/(app)/appointments")} />
                {appts.data.map((a) => (
                  <Card key={a.id} className="mb-2 flex-row items-center">
                    <Ionicons name="calendar" size={22} color={colors.brand[600]} />
                    <View className="ml-3 flex-1">
                      <Text weight="semibold">{a.doctor_name}</Text>
                      <Text variant="caption" tone="muted">{date(a.scheduled_at)}{a.facility_name ? ` · ${a.facility_name}` : ""}</Text>
                    </View>
                  </Card>
                ))}
              </>
            ) : null}

            <Disclaimer />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
