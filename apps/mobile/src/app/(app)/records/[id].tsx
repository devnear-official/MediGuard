import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Alert, Image, Pressable, Share, View } from "react-native";
import { useAnalyzeLab } from "@/api/labs";
import { useAccessLevel, useMember } from "@/api/members";
import { createShareLink, useDeleteRecord, useRecord, useScanPrescription } from "@/api/records";
import { Badge, Button, Card, ChipGroup, ErrorState, LoadingState, Notice, Screen, SectionTitle, Text } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { signedUrl } from "@/lib/upload";
import { listWallet, removeFromWallet, saveToWallet } from "@/lib/wallet";
import { colors } from "@/theme/tokens";
import { supabase } from "@/lib/supabase";

export default function RecordDetail() {
  const { t, date } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const record = useRecord(id);
  const member = useMember(record.data?.family_member_id);
  const access = useAccessLevel(record.data?.family_member_id);
  const del = useDeleteRecord();
  const scan = useScanPrescription();
  const analyze = useAnalyzeLab();
  const [preview, setPreview] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [hours, setHours] = useState(24);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const r = record.data;
  useEffect(() => {
    if (r?.storage_path && r.mime_type?.startsWith("image/")) signedUrl(r.storage_path, 600).then(setPreview).catch(() => {});
    if (r) listWallet().then((w) => setOffline(w.some((i) => i.recordId === r.id)));
  }, [r]);

  if (record.isLoading) return <LoadingState />;
  if (record.error || !r) return <ErrorState error={record.error} onRetry={() => record.refetch()} />;
  const lvl = access.data ?? 0;

  const wrap = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try { await fn(); } catch (e) { setError(t(errorKey(e))); } finally { setBusy(null); }
  };

  const open = () => wrap("open", async () => { await WebBrowser.openBrowserAsync(await signedUrl(r.storage_path!, 300)); });
  const share = () => wrap("share", async () => {
    const url = await createShareLink(r.id, hours);
    await Share.share({ message: `${r.title}\n${url}` });
  });
  const toggleOffline = () => wrap("offline", async () => {
    if (offline) { await removeFromWallet(r.id); setOffline(false); }
    else {
      await saveToWallet({ ...r, storage_path: r.storage_path!, mime_type: r.mime_type!, memberName: member.data?.full_name ?? "" });
      setOffline(true);
    }
    await supabase.from("medical_records").update({ in_offline_wallet: !offline }).eq("id", r.id);
  });
  const runScan = () => wrap("scan", async () => {
    const res = await scan.mutateAsync(r.id);
    router.push(`/(app)/scan/${res.prescription_id}`);
  });
  const runLab = () => wrap("lab", async () => {
    const res = await analyze.mutateAsync(r.id);
    router.push(`/(app)/labs/${res.lab_report_id}`);
  });
  const onDelete = () => Alert.alert(t("common.delete"), t("records.deleteConfirm"), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("common.delete"), style: "destructive", onPress: async () => { await removeFromWallet(r.id); await del.mutateAsync(r); router.back(); } },
  ]);

  return (
    <Screen title={t(`recordTypes.${r.record_type}`)}>
      <Text variant="title">{r.title}</Text>
      <View className="mt-1 flex-row flex-wrap items-center gap-2">
        <Text tone="muted">{date(r.record_date)}</Text>
        {r.provider_name ? <Text tone="muted">· {r.provider_name}</Text> : null}
        {offline ? <Badge label={t("records.savedOffline")} tone="teal" icon="download" /> : null}
      </View>
      {error ? <View className="mt-3"><Notice tone="danger">{error}</Notice></View> : null}

      {r.storage_path ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t("records.open")} onPress={open} className="mt-4 overflow-hidden rounded-2xl border border-line bg-card">
          {preview ? (
            <Image source={{ uri: preview }} style={{ width: "100%", height: 280 }} resizeMode="contain" accessibilityIgnoresInvertColors />
          ) : (
            <View className="h-32 items-center justify-center">
              <Ionicons name="document-attach-outline" size={40} color={colors.brand[600]} />
              <Text variant="label" tone="brand" className="mt-1">{t("records.open")}</Text>
            </View>
          )}
        </Pressable>
      ) : null}

      {r.description ? <Card className="mt-4"><Text>{r.description}</Text></Card> : null}

      {r.storage_path && lvl >= 2 && r.record_type === "prescription" ? (
        <Button title={t("records.scanAsRx")} icon="sparkles-outline" variant="teal" className="mt-4" loading={busy === "scan"} onPress={runScan} />
      ) : null}
      {r.storage_path && lvl >= 2 && r.record_type === "lab_report" ? (
        <Button title={t("records.analyzeLab")} icon="sparkles-outline" variant="teal" className="mt-4" loading={busy === "lab"} onPress={runLab} />
      ) : null}

      {r.storage_path ? (
        <>
          <SectionTitle title={t("common.share")} />
          <Card>
            <Button title={offline ? t("wallet.remove") : t("records.saveOffline")} icon={offline ? "trash-outline" : "download-outline"}
              variant="outline" loading={busy === "offline"} onPress={toggleOffline} />
            {lvl >= 4 ? (
              <View className="mt-4">
                <ChipGroup label={t("records.shareHours")} value={hours} onChange={(v) => setHours(v as number)}
                  options={[1, 24, 72, 168].map((h) => ({ value: h, label: h < 24 ? `${h}h` : `${h / 24}d` }))} />
                <Button title={t("records.shareLink")} icon="link-outline" variant="secondary" loading={busy === "share"} onPress={share} />
                <Text variant="caption" tone="muted" className="mt-2">{t("records.shareCreated")}</Text>
              </View>
            ) : null}
          </Card>
        </>
      ) : null}

      {lvl >= 3 ? <Button title={t("common.delete")} variant="danger" icon="trash-outline" className="mt-6" loading={del.isPending} onPress={onDelete} /> : null}
    </Screen>
  );
}
