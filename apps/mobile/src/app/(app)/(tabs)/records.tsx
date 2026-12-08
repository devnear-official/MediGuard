import Ionicons from "@expo/vector-icons/Ionicons";
import { RECORD_TYPES, type RecordType } from "@medibox/shared";
import { router } from "expo-router";
import { useDeferredValue, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveMember } from "@/api/members";
import { useRecords, type MedicalRecord } from "@/api/records";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Badge, Button, EmptyState, ErrorState, LoadingState, OfflineBanner, Text } from "@/components/ui";
import { RECORD_ICON } from "@/features/recordIcons";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

export default function Records() {
  const { t, date } = useT();
  const { member } = useActiveMember();
  const [search, setSearch] = useState("");
  const [type, setType] = useState<RecordType | null>(null);
  const deferred = useDeferredValue(search);
  const records = useRecords(member?.id, deferred, type);

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-surface">
      <OfflineBanner />
      <View className="px-4 pt-3">
        <View className="mb-3 flex-row items-center justify-between">
          <Text variant="title">{t("records.title")}</Text>
          <Button title={t("common.add")} size="sm" icon="add" onPress={() => router.push("/(app)/records/new")} />
        </View>
        <MemberSwitcher />
        <View className="mt-3 min-h-[48px] flex-row items-center rounded-xl border border-line bg-card px-3">
          <Ionicons name="search" size={18} color={colors.ink[400]} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t("records.searchPlaceholder")}
            placeholderTextColor={colors.ink[400]}
            accessibilityLabel={t("common.search")}
            className="ml-2 flex-1 py-2 text-[16px] text-ink-900"
            style={{ fontFamily: "HindSiliguri_400Regular" }}
            returnKeyType="search"
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3" contentContainerClassName="gap-2 pb-1">
          {[null, ...RECORD_TYPES].map((rt) => (
            <Pressable key={rt ?? "all"} accessibilityRole="radio" accessibilityState={{ checked: type === rt }} onPress={() => setType(rt)}
              className={`min-h-[38px] justify-center rounded-full border px-3 ${type === rt ? "border-brand-700 bg-brand-700" : "border-line bg-card"}`}>
              <Text variant="caption" weight="medium" tone={type === rt ? "inverse" : "default"}>{rt ? t(`recordTypes.${rt}`) : t("common.all")}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {records.isLoading && !records.data ? <LoadingState /> : records.error && !records.data ? (
        <ErrorState error={records.error} onRetry={() => records.refetch()} />
      ) : (
        <FlatList
          data={records.data ?? []}
          keyExtractor={(r) => r.id}
          contentContainerClassName="px-4 pb-10 pt-3"
          refreshControl={<RefreshControl refreshing={records.isRefetching} onRefresh={() => { records.refetch(); }} tintColor={colors.brand[700]} />}
          initialNumToRender={12}
          windowSize={7}
          ListEmptyComponent={
            <EmptyState icon="folder-open-outline" title={t("records.empty")} body={t("records.emptyBody")} action={t("records.add")} onAction={() => router.push("/(app)/records/new")} />
          }
          renderItem={({ item }) => <RecordRow r={item} date={date} t={t} />}
        />
      )}
    </SafeAreaView>
  );
}

function RecordRow({ r, date, t }: { r: Pick<MedicalRecord, "id" | "record_type" | "title" | "record_date" | "provider_name" | "mime_type" | "in_offline_wallet">; date: (s: string) => string; t: ReturnType<typeof useT>["t"] }) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/(app)/records/${r.id}`)}
      className="mb-2 flex-row items-center rounded-2xl border border-line bg-card p-3 active:bg-surface">
      <View className="mr-3 h-11 w-11 items-center justify-center rounded-xl bg-brand-50">
        <Ionicons name={RECORD_ICON[r.record_type]} size={22} color={colors.brand[700]} />
      </View>
      <View className="flex-1">
        <Text weight="semibold" numberOfLines={1}>{r.title}</Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {t(`recordTypes.${r.record_type}`)} · {date(r.record_date)}{r.provider_name ? ` · ${r.provider_name}` : ""}
        </Text>
      </View>
      {r.in_offline_wallet ? <Badge label={t("records.savedOffline")} tone="teal" icon="download" /> : null}
      {r.mime_type ? <Ionicons name={r.mime_type === "application/pdf" ? "document-attach-outline" : "image-outline"} size={18} color={colors.ink[400]} style={{ marginLeft: 6 }} /> : null}
    </Pressable>
  );
}
