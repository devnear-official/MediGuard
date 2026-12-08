import Ionicons from "@expo/vector-icons/Ionicons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Alert, Image, Pressable, View } from "react-native";
import { useMembers, useMemberSummary } from "@/api/members";
import { Button, Card, EmptyState, IconButton, LoadingState, Notice, Screen, SectionTitle, Text } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { listWallet, removeFromWallet, saveToWallet } from "@/lib/wallet";
import { useAppStore } from "@/stores/app";
import { colors } from "@/theme/tokens";

/**
 * Offline health wallet. Documents are downloaded to the phone; the emergency summary comes from the
 * persisted query cache, so both open without internet.
 */
export default function Wallet() {
  const { t, date } = useT();
  const qc = useQueryClient();
  const items = useQuery({ queryKey: ["wallet"], queryFn: listWallet, networkMode: "always" });
  const members = useMembers();
  const activeId = useAppStore((s) => s.activeMemberId) ?? members.data?.[0]?.id;
  const summary = useMemberSummary(activeId ?? undefined);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = summary.data as { member?: { name: string; blood_group: string | null }; allergies?: { allergen: string }[]; medications?: { name: string; dose: string }[] } | undefined;

  const sync = async () => {
    setSyncing(true);
    setError(null);
    try {
      // Re-download every record flagged "keep offline" on the server (e.g. after reinstall).
      const { data } = await supabase.from("medical_records")
        .select("id, title, record_type, record_date, storage_path, mime_type, family_members(full_name)")
        .eq("in_offline_wallet", true).not("storage_path", "is", null).limit(50);
      for (const r of data ?? []) {
        await saveToWallet({ ...r, storage_path: r.storage_path!, mime_type: r.mime_type!, memberName: (r.family_members as unknown as { full_name: string }).full_name });
      }
      await qc.invalidateQueries({ queryKey: ["wallet"] });
      await summary.refetch();
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Screen title={t("wallet.title")}>
      <Notice tone="info" icon="cloud-offline-outline">{t("wallet.intro")}</Notice>
      {error ? <View className="mt-3"><Notice tone="danger">{error}</Notice></View> : null}

      {s?.member ? (
        <Card className="mt-4 border-danger-50">
          <View className="flex-row items-center">
            <Ionicons name="medkit" size={20} color={colors.danger[600]} />
            <Text weight="bold" className="ml-2 flex-1">{s.member.name}</Text>
            {s.member.blood_group ? <Text weight="bold" tone="danger">{s.member.blood_group}</Text> : null}
          </View>
          <Text variant="caption" tone="muted" className="mt-2">{t("family.allergies")}: {s.allergies?.map((a) => a.allergen).join(", ") || t("common.none")}</Text>
          <Text variant="caption" tone="muted">{t("visitPrep.currentMeds")}: {s.medications?.map((m) => m.name).join(", ") || t("common.none")}</Text>
        </Card>
      ) : null}

      <Button title={t("wallet.syncNow")} icon="sync-outline" variant="outline" className="mt-4" loading={syncing} onPress={sync} />

      <SectionTitle title={t("records.title")} />
      {items.isLoading ? <LoadingState /> : !items.data?.length ? (
        <EmptyState icon="wallet-outline" title={t("wallet.empty")} body={t("records.saveOffline")} />
      ) : items.data.map((i) => (
        <Pressable key={i.recordId} accessibilityRole="button" onPress={() => Sharing.shareAsync(i.uri, { mimeType: i.mimeType })}
          className="mb-2 flex-row items-center rounded-2xl border border-line bg-card p-3 active:bg-surface">
          {i.mimeType.startsWith("image/") ? (
            <Image source={{ uri: i.uri }} className="h-12 w-12 rounded-lg" accessibilityIgnoresInvertColors />
          ) : (
            <View className="h-12 w-12 items-center justify-center rounded-lg bg-danger-50"><Ionicons name="document" size={22} color={colors.danger[600]} /></View>
          )}
          <View className="ml-3 flex-1">
            <Text weight="semibold" numberOfLines={1}>{i.title}</Text>
            <Text variant="caption" tone="muted">{i.memberName} · {date(i.recordDate)}</Text>
          </View>
          <IconButton icon="trash-outline" label={t("wallet.remove")} onPress={() =>
            Alert.alert(t("wallet.remove"), i.title, [
              { text: t("common.cancel"), style: "cancel" },
              { text: t("common.delete"), style: "destructive", onPress: async () => { await removeFromWallet(i.recordId); qc.invalidateQueries({ queryKey: ["wallet"] }); } },
            ])} />
        </Pressable>
      ))}
    </Screen>
  );
}
