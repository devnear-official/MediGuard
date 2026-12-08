import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, View } from "react-native";
import { useArticle, useBookmarks, useToggleBookmark } from "@/api/misc";
import { Badge, Disclaimer, ErrorState, IconButton, LoadingState, Screen, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

/** Renders plain-text article bodies with simple markdown-ish headings ("## ") and bullets ("- "). */
function Body({ text }: { text: string }) {
  return (
    <View>
      {text.split(/\n{2,}/).map((block, i) => {
        if (block.startsWith("## ")) return <Text key={i} variant="heading" className="mb-2 mt-4">{block.slice(3)}</Text>;
        if (block.split("\n").every((l) => l.startsWith("- "))) {
          return (
            <View key={i} className="mb-3">
              {block.split("\n").map((l, j) => <Text key={j} className="mb-1">{`•  ${l.slice(2)}`}</Text>)}
            </View>
          );
        }
        return <Text key={i} className="mb-3">{block}</Text>;
      })}
    </View>
  );
}

export default function ArticleDetail() {
  const { t, lang, date } = useT();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const a = useArticle(slug);
  const bookmarks = useBookmarks();
  const toggle = useToggleBookmark();
  if (a.isLoading) return <LoadingState />;
  if (a.error || !a.data) return <ErrorState error={a.error} onRetry={() => a.refetch()} />;
  const art = a.data;
  const title = lang === "bn" ? art.title_bn ?? art.title_en : art.title_en ?? art.title_bn;
  const body = lang === "bn" ? art.body_bn ?? art.body_en : art.body_en ?? art.body_bn;
  const saved = bookmarks.data?.includes(art.id) ?? false;
  const sources = (Array.isArray(art.sources) ? art.sources : []) as { title: string; url: string }[];

  return (
    <Screen title=""
      headerRight={() => <IconButton icon={saved ? "bookmark" : "bookmark-outline"} tone="brand" label={t("articles.bookmarks")}
        onPress={() => toggle.mutate({ articleId: art.id, on: !saved })} />}>
      <Text variant="caption" tone="teal" weight="semibold">{art.category}</Text>
      <Text variant="title" className="mt-1">{title}</Text>
      <View className="mb-4 mt-2 flex-row items-center gap-2">
        <Badge label={t("articles.reviewed")} tone="success" icon="shield-checkmark" />
        {art.reviewed_at ? <Text variant="caption" tone="muted">{date(art.reviewed_at)}</Text> : null}
      </View>
      {body ? <Body text={body} /> : null}
      {sources.length ? (
        <>
          <SectionTitle title={t("articles.sources")} />
          {sources.map((s) => (
            <Pressable key={s.url} accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(s.url)} className="min-h-[44px] flex-row items-center">
              <Ionicons name="open-outline" size={16} color={colors.brand[700]} />
              <Text variant="label" tone="brand" className="ml-2 flex-1">{s.title}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
      <Disclaimer />
    </Screen>
  );
}
