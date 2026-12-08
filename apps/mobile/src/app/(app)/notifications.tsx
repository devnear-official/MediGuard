import { useInbox, useMarkAllRead } from "@/api/misc";
import { Button, EmptyState, ErrorState, ListRow, LoadingState, Screen, type IconName } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { View } from "react-native";

const ICON: Record<string, IconName> = {
  medication_reminder: "medkit-outline", appointment_reminder: "calendar-outline", refill_reminder: "cart-outline",
  follow_up: "repeat-outline", caregiver_alert: "people-outline", record_reminder: "document-outline",
  blood_request: "water-outline", system: "information-circle-outline",
};

export default function Notifications() {
  const { t, date } = useT();
  const inbox = useInbox();
  const markAll = useMarkAllRead();
  const unread = (inbox.data ?? []).some((n) => !n.read_at);

  return (
    <Screen title={t("notifications.title")} refreshing={inbox.isRefetching} onRefresh={() => { inbox.refetch(); }}>
      {unread ? <Button title={t("notifications.markAll")} size="sm" variant="ghost" className="self-end" loading={markAll.isPending} onPress={() => markAll.mutate()} /> : null}
      {inbox.isLoading ? <LoadingState /> : inbox.error ? <ErrorState error={inbox.error} onRetry={() => inbox.refetch()} /> : !inbox.data?.length ? (
        <EmptyState icon="notifications-off-outline" title={t("notifications.empty")} />
      ) : inbox.data.map((n) => (
        <View key={n.id} className={`mb-2 rounded-2xl border px-3 ${n.read_at ? "border-line bg-card" : "border-brand-100 bg-brand-50"}`}>
          <ListRow icon={ICON[n.type] ?? "notifications-outline"} iconTone={n.type === "caregiver_alert" || n.type === "blood_request" ? "danger" : "brand"}
            title={n.title} subtitle={`${n.body} · ${date(n.created_at)}`} />
        </View>
      ))}
    </Screen>
  );
}
