import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useDeferredValue, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useArticles, useBookmarks } from "@/api/misc";
import { ChipGroup, EmptyState, ErrorState, LoadingState, Screen, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

export default function Articles() {
  const { t, lang, date } = useT();
  const [q, setQ] = useState("");
  const [saved, setSaved] = useState(false);
  const deferred = useDeferredValue(q);
  const articles = useArticles(null, deferred);
  const bookmarks = useBookmarks();
  const list = (articles.data ?? []).filter((a) => !saved || bookmarks.data?.includes(a.id));

  return (
    <Screen title={t("articles.title")} refreshing={articles.isRefetching} onRefresh={() => { articles.refetch(); }}>
      <View className="min-h-[48px] flex-row items-center rounded-xl border border-line bg-card px-3">
        <Ionicons name="search" size={18} color={colors.ink[400]} />
        <TextInput value={q} onChangeText={setQ} placeholder={t("common.search")} placeholderTextColor={colors.ink[400]} accessibilityLabel={t("common.search")}
          className="ml-2 flex-1 text-[16px] text-ink-900" style={{ fontFamily: "HindSiliguri_400Regular" }} />
      </View>
      <View className="mt-3">
        <ChipGroup value={saved ? "saved" : "all"} onChange={(v) => setSaved(v === "saved")}
          options={[{ value: "all", label: t("common.all") }, { value: "saved", label: t("articles.bookmarks") }]} />
      </View>
      {articles.isLoading ? <LoadingState /> : articles.error ? <ErrorState error={articles.error} onRetry={() => articles.refetch()} /> : !list.length ? (
        <EmptyState icon="book-outline" title={t("articles.empty")} />
      ) : list.map((a) => {
        const title = lang === "bn" ? a.title_bn ?? a.title_en : a.title_en ?? a.title_bn;
        const summary = lang === "bn" ? a.summary_bn ?? a.summary_en : a.summary_en ?? a.summary_bn;
        return (
          <Pressable key={a.id} accessibilityRole="button" onPress={() => router.push(`/(app)/articles/${a.slug}`)}
            className="mb-2 rounded-2xl border border-line bg-card p-4 active:bg-surface">
            <Text variant="caption" tone="teal" weight="semibold">{a.category}</Text>
            <Text variant="heading" className="mt-0.5">{title}</Text>
            {summary ? <Text tone="muted" numberOfLines={2} className="mt-1">{summary}</Text> : null}
            {a.published_at ? <Text variant="caption" tone="muted" className="mt-2">{date(a.published_at)}</Text> : null}
          </Pressable>
        );
      })}
    </Screen>
  );
}
