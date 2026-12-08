import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useActiveMember } from "@/api/members";
import { useCreateBlankPrescription, useCreateRecord, useScanPrescription } from "@/api/records";
import { FilePicker } from "@/components/FilePicker";
import { Button, Card, LoadingState, Notice, Screen, Text, todayIso } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import type { PickedFile } from "@/lib/upload";
import { colors } from "@/theme/tokens";

/** Step 1: capture → upload as a prescription record → AI extraction → review screen. */
export default function ScanPrescription() {
  const { t, date } = useT();
  const { member } = useActiveMember();
  const [file, setFile] = useState<PickedFile | null>(null);
  const createRecord = useCreateRecord();
  const scan = useScanPrescription();
  const blank = useCreateBlankPrescription();
  const [error, setError] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  const processing = createRecord.isPending || scan.isPending;

  const start = async () => {
    if (!member || !file) return;
    setError(null);
    try {
      const rid = recordId ?? (await createRecord.mutateAsync({
        file,
        values: {
          family_member_id: member.id, record_type: "prescription", title: `${t("recordTypes.prescription")} · ${date(todayIso())}`,
          record_date: todayIso(), tags: [], in_offline_wallet: false,
        },
      })).id;
      setRecordId(rid);
      const res = await scan.mutateAsync(rid);
      router.replace(`/(app)/scan/${res.prescription_id}`);
    } catch (e) {
      const code = (e as { code?: string })?.code;
      setError(code === "not_a_prescription" || (e as { status?: number })?.status === 422 ? t("scanner.notPrescription") : t(errorKey(e)));
    }
  };

  const manual = async () => {
    if (!member) return;
    const rx = await blank.mutateAsync({ memberId: member.id, recordId: recordId ?? undefined });
    router.replace(`/(app)/scan/${rx.id}`);
  };

  if (processing) {
    return (
      <Screen title={t("scanner.title")}>
        <LoadingState label={createRecord.isPending ? t("records.uploading") : t("scanner.processing")} />
      </Screen>
    );
  }

  return (
    <Screen title={t("scanner.title")}>
      <Card className="mb-4 flex-row items-start bg-brand-50">
        <Ionicons name="bulb-outline" size={22} color={colors.brand[700]} />
        <Text variant="label" tone="brand" className="ml-2 flex-1">{t("scanner.intro")}</Text>
      </Card>
      {error ? <View className="mb-3"><Notice tone="danger">{error}</Notice></View> : null}
      <FilePicker value={file} onChange={(f) => { setFile(f); setRecordId(null); }} />
      <Button title={t("scanner.title")} icon="sparkles-outline" size="lg" disabled={!file || !member} onPress={start} />
      <Button title={t("scanner.manual")} variant="ghost" className="mt-3" loading={blank.isPending} onPress={manual} />
      <Text variant="caption" tone="muted" className="mt-4 text-center">{t("scanner.reviewWarning")}</Text>
    </Screen>
  );
}
