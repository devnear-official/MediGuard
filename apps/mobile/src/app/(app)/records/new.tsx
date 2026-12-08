import { medicalRecordSchema, RECORD_TYPES, type RecordType } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useActiveMember } from "@/api/members";
import { useCreateRecord } from "@/api/records";
import { FilePicker } from "@/components/FilePicker";
import { Button, Field, FormChips, FormDate, FormInput, FormToggle, Notice, Screen, Text, todayIso, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import type { PickedFile } from "@/lib/upload";
import { saveToWallet } from "@/lib/wallet";

export default function NewRecord() {
  const { t } = useT();
  const { type } = useLocalSearchParams<{ type?: RecordType }>();
  const { member } = useActiveMember();
  const create = useCreateRecord();
  const [file, setFile] = useState<PickedFile | null>(null);
  const { control, handleSubmit, formState, watch } = useZodForm(medicalRecordSchema, {
    family_member_id: member?.id ?? "",
    record_type: type ?? "prescription",
    title: "",
    record_date: todayIso(),
    tags: [],
    in_offline_wallet: false,
  });
  const recordType = watch("record_type");

  const onSubmit = handleSubmit(async (values) => {
    const rec = await create.mutateAsync({ values: { ...values, family_member_id: member!.id }, file });
    if (values.in_offline_wallet && rec.storage_path && rec.mime_type) {
      saveToWallet({ ...rec, storage_path: rec.storage_path, mime_type: rec.mime_type, memberName: member!.full_name }).catch(() => {});
    }
    router.replace(`/(app)/records/${rec.id}`);
  });

  return (
    <Screen title={t("records.add")}>
      {member ? <Text variant="caption" tone="muted" className="mb-3">{`${t("home.viewing")}: ${member.full_name}`}</Text> : null}
      {create.error ? <Notice tone="danger">{t(errorKey(create.error))}</Notice> : null}
      <Field label={t("records.file")} optional>
        <FilePicker value={file} onChange={setFile} />
      </Field>
      <FormChips control={control} name="record_type" label={t("records.type")} options={RECORD_TYPES.map((r) => ({ value: r, label: t(`recordTypes.${r}`) }))} />
      <FormInput control={control} name="title" label={t("records.titleField")} placeholder={t(`recordTypes.${recordType}`)} />
      <FormDate control={control} name="record_date" label={t("records.date")} maximumDate={new Date()} />
      <FormInput control={control} name="provider_name" label={t("records.provider")} optional />
      <FormInput control={control} name="description" label={t("records.description")} optional multiline />
      {file ? <FormToggle control={control} name="in_offline_wallet" label={t("records.saveOffline")} /> : null}
      <Button title={t("common.save")} size="lg" className="mt-2" loading={formState.isSubmitting || create.isPending} disabled={!member} onPress={() => onSubmit()} />
    </Screen>
  );
}
