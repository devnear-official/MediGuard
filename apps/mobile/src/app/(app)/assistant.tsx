import Ionicons from "@expo/vector-icons/Ionicons";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useActiveMember } from "@/api/members";
import { useConversationMessages, useSendChat, type ChatMessage } from "@/api/misc";
import { Badge, Button, Notice, OfflineBanner, Text, ToggleRow } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Stack } from "expo-router";

export default function Assistant() {
  const { t, lang } = useT();
  const { member } = useActiveMember();
  const qc = useQueryClient();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const history = useConversationMessages(conversationId);
  const send = useSendChat();
  const list = useRef<FlatList<ChatMessage>>(null);
  const messages = [...(history.data ?? []), ...pending];

  const submit = async (text: string) => {
    const msg = text.trim();
    if (!msg || send.isPending) return;
    setInput("");
    setPending((p) => [...p, { id: `tmp${Date.now()}`, role: "user", content: msg }]);
    try {
      const res = await send.mutateAsync({
        conversation_id: conversationId ?? undefined, family_member_id: member?.id, message: msg, language: lang, share_records: share,
      });
      setConversationId(res.conversation_id);
      await qc.invalidateQueries({ queryKey: ["chat", res.conversation_id] });
      setPending([]);
    } catch {
      setPending((p) => p.slice(0, -1));
      setInput(msg);
    }
    setTimeout(() => list.current?.scrollToEnd({ animated: true }), 100);
  };

  const reset = () => { setConversationId(null); setPending([]); setShare(false); send.reset(); };

  return (
    <SafeAreaView edges={["bottom"]} className="flex-1 bg-surface">
      <Stack.Screen options={{ title: t("assistant.title"), headerRight: () => (
        <Pressable accessibilityRole="button" onPress={reset} className="min-h-[44px] justify-center px-2">
          <Text variant="label" tone="brand">{t("assistant.newChat")}</Text>
        </Pressable>
      ) }} />
      <OfflineBanner />
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={90}>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerClassName="px-4 pb-4 pt-2"
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
          ListHeaderComponent={
            <View className="mb-3">
              <Notice tone="info" icon="sparkles-outline">{t("assistant.intro")}</Notice>
              {member && !conversationId ? (
                <View className="mt-2 rounded-2xl border border-line bg-card px-3">
                  <ToggleRow label={t("assistant.shareRecords", { name: member.full_name })} description={t("assistant.shareRecordsHelp")} value={share} onChange={setShare} />
                </View>
              ) : null}
              {messages.length === 0 ? (
                <View className="mt-4">
                  <Text variant="label" tone="muted" className="mb-2">{t("assistant.suggestions")}</Text>
                  {(["assistant.s1", "assistant.s2", "assistant.s3"] as const).map((k) => (
                    <Button key={k} title={t(k)} variant="outline" size="sm" className="mb-2 self-start" onPress={() => submit(t(k))} />
                  ))}
                </View>
              ) : null}
            </View>
          }
          renderItem={({ item }) => <Bubble m={item} />}
          ListFooterComponent={send.isPending ? (
            <View className="mb-3 flex-row items-center self-start rounded-2xl bg-card px-4 py-3">
              <ActivityIndicator color={colors.brand[600]} />
              <Text tone="muted" className="ml-2">{t("assistant.thinking")}</Text>
            </View>
          ) : send.error ? <Notice tone="danger">{t(errorKey(send.error))}</Notice> : undefined}
        />
        <View className="flex-row items-end border-t border-line bg-card px-3 py-2">
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={t("assistant.placeholder")}
            placeholderTextColor={colors.ink[400]}
            multiline
            maxLength={2000}
            accessibilityLabel={t("assistant.placeholder")}
            className="max-h-32 min-h-[46px] flex-1 rounded-2xl bg-surface px-4 py-2.5 text-[16px] text-ink-900"
            style={{ fontFamily: "HindSiliguri_400Regular" }}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={t("common.next")} disabled={!input.trim() || send.isPending} onPress={() => submit(input)}
            className={`ml-2 h-12 w-12 items-center justify-center rounded-full ${input.trim() ? "bg-brand-700" : "bg-line"}`}>
            <Ionicons name="send" size={20} color="#fff" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Bubble({ m }: { m: ChatMessage }) {
  const { t } = useT();
  const mine = m.role === "user";
  return (
    <View className={`mb-3 max-w-[88%] ${mine ? "self-end" : "self-start"}`}>
      {m.metadata?.urgent ? <View className="mb-2"><Notice tone="danger" icon="call">{t("assistant.urgent")}</Notice></View> : null}
      <View className={`rounded-2xl px-4 py-3 ${mine ? "rounded-br-md bg-brand-700" : "rounded-bl-md border border-line bg-card"}`}>
        <Text tone={mine ? "inverse" : "default"} selectable>{m.content}</Text>
      </View>
      {!mine ? (
        <View className="mt-1 flex-row flex-wrap items-center gap-1">
          <Badge label={t("common.aiGenerated")} />
          {m.metadata?.used_records?.length ? <Text variant="caption" tone="muted">{`${t("assistant.usedRecords")} ${m.metadata.used_records.join(", ")}`}</Text> : null}
        </View>
      ) : null}
      {!mine && m.metadata?.sources?.length ? (
        <Text variant="caption" tone="muted" className="mt-1">{m.metadata.sources.map((s) => s.title).join(" · ")}</Text>
      ) : null}
    </View>
  );
}
