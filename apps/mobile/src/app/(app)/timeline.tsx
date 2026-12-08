import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveMember } from "@/api/members";
import { useTimeline } from "@/api/misc";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { EmptyState, ErrorState, LoadingState, OfflineBanner, Text, type IconName } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Stack } from "expo-router";

const KIND: Record<string, { icon: IconName; color: string; href?: (id: string) => string }> = {
  record: { icon: "document-text", color: colors.brand[600], href: (id) => `/(app)/records/${id}` },
  prescription: { icon: "receipt", color: colors.brand[700], href: (id) => `/(app)/scan/${id}` },
  visit: { icon: "medkit", color: colors.teal[600] },
  lab_report: { icon: "flask", color: colors.teal[700], href: (id) => `/(app)/labs/${id}` },
  medication_start: { icon: "medical", color: colors.success[600], href: (id) => `/(app)/medicines/${id}` },
  appointment: { icon: "calendar", color: colors.warning[600] },
  condition: { icon: "fitness", color: colors.danger[600] },
  metric: { icon: "pulse", color: colors.ink[500] },
};

export default function Timeline() {
  const { t, date } = useT();
  const { member } = useActiveMember();
  const q = useTimeline(member?.id);
  const items = q.data?.pages.flat() ?? [];

  return (
    <SafeAreaView edges={["bottom"]} className="flex-1 bg-surface">
      <Stack.Screen options={{ title: t("timeline.title") }} />
      <OfflineBanner />
      {q.isLoading ? <LoadingState /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : (
        <FlatList
          data={items}
          keyExtractor={(i) => `${i.kind}${i.ref_id}`}
          contentContainerClassName="px-4 pb-10 pt-2"
          ListHeaderComponent={<View className="mb-4"><MemberSwitcher /></View>}
          ListEmptyComponent={<EmptyState icon="time-outline" title={t("timeline.empty")} />}
          onEndReached={() => q.hasNextPage && q.fetchNextPage()}
          onEndReachedThreshold={0.4}
          ListFooterComponent={q.isFetchingNextPage ? <ActivityIndicator color={colors.brand[700]} /> : undefined}
          renderItem={({ item, index }) => {
            const k = KIND[item.kind ?? ""] ?? KIND.record!;
            const label = item.kind === "metric" ? t(`metrics.${item.title}`) : item.title;
            const href = k.href && item.ref_id ? k.href(item.ref_id) : null;
            return (
              <Pressable accessibilityRole={href ? "button" : undefined} disabled={!href} onPress={() => href && router.push(href as never)} className="flex-row">
                <View className="mr-3 items-center">
                  <View className="h-9 w-9 items-center justify-center rounded-full bg-card" style={{ borderWidth: 2, borderColor: k.color }}>
                    <Ionicons name={k.icon} size={16} color={k.color} />
                  </View>
                  {index < items.length - 1 ? <View className="w-0.5 flex-1 bg-line" /> : null}
                </View>
                <View className="flex-1 pb-5">
                  <Text variant="caption" tone="muted">{item.occurred_at ? date(item.occurred_at) : ""} · {t(`timeline.kinds.${item.kind}`)}</Text>
                  <Text weight="semibold">{label}</Text>
                  {item.subtitle ? <Text variant="caption" tone="muted">{item.subtitle}</Text> : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}
