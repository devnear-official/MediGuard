import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useAnalyzeLab, useLabReports } from "@/api/labs";
import { useActiveMember } from "@/api/members";
import { useCreateRecord } from "@/api/records";
import { FilePicker } from "@/components/FilePicker";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Notice, Screen, SectionTitle, Text, todayIso } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import type { PickedFile } from "@/lib/upload";
import { colors } from "@/theme/tokens";

export default function Labs() {
  const { t, date } = useT();
  const { member } = useActiveMember();
  const reports = useLabReports(member?.id);
  const createRecord = useCreateRecord();
  const analyze = useAnalyzeLab();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    if (!member || !file) return;
    setError(null);
    try {
      const rec = await createRecord.mutateAsync({
        file,
        values: { family_member_id: member.id, record_type: "lab_report", title: `${t("recordTypes.lab_report")} · ${date(todayIso())}`, record_date: todayIso(), tags: [], in_offline_wallet: false },
      });
      const res = await analyze.mutateAsync(rec.id);
      setFile(null);
      router.push(`/(app)/labs/${res.lab_report_id}`);
    } catch (e) {
      setError((e as { status?: number }).status === 422 ? t("labs.notLab") : t(errorKey(e)));
    }
  };
  const busy = createRecord.isPending || analyze.isPending;

  return (
    <Screen title={t("labs.title")} refreshing={reports.isRefetching} onRefresh={() => { reports.refetch(); }}>
      <MemberSwitcher />
      <Card className="mt-4">
        <Text variant="heading" className="mb-3">{t("labs.upload")}</Text>
        {error ? <View className="mb-3"><Notice tone="danger">{error}</Notice></View> : null}
        {busy ? <LoadingState label={createRecord.isPending ? t("records.uploading") : t("labs.analyzing")} /> : (
          <>
            <FilePicker value={file} onChange={setFile} />
            <Button title={t("records.analyzeLab")} icon="sparkles-outline" variant="teal" disabled={!file} onPress={upload} />
          </>
        )}
      </Card>
      <SectionTitle title={t("labs.title")} />
      {reports.isLoading ? <LoadingState /> : reports.error ? <ErrorState error={reports.error} onRetry={() => reports.refetch()} /> : !reports.data?.length ? (
        <EmptyState icon="flask-outline" title={t("labs.empty")} />
      ) : reports.data.map((r) => {
        const abnormal = r.lab_report_results.filter((x) => !["normal", "unknown"].includes(x.flag)).length;
        return (
          <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push(`/(app)/labs/${r.id}`)}
            className="mb-2 flex-row items-center rounded-2xl border border-line bg-card p-3 active:bg-surface">
            <View className="mr-3 h-11 w-11 items-center justify-center rounded-xl bg-teal-50">
              <Ionicons name="flask" size={20} color={colors.teal[600]} />
            </View>
            <View className="flex-1">
              <Text weight="semibold">{r.lab_name ?? t("recordTypes.lab_report")}</Text>
              <Text variant="caption" tone="muted">{r.report_date ? date(r.report_date) : "—"} · {r.lab_report_results.length} {t("labs.test")}</Text>
            </View>
            {!r.confirmed_at ? <Badge label={t("labs.review")} tone="warning" /> : abnormal ? <Badge label={`${abnormal} !`} tone="danger" /> : <Badge label={t("labs.flag.normal")} tone="success" />}
          </Pressable>
        );
      })}
    </Screen>
  );
}
