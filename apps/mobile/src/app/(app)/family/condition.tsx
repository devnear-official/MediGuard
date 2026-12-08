import { CONDITION_KINDS, conditionSchema, type ConditionInput } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useAddCondition } from "@/api/members";
import { Button, FormChips, FormDate, FormInput, FormToggle, Notice, Screen , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

export default function AddCondition() {
  const { t } = useT();
  const { member } = useLocalSearchParams<{ member: string }>();
  const add = useAddCondition();
  const { control, handleSubmit, formState } = useZodForm(conditionSchema, { family_member_id: member, name: "", kind: "chronic", is_active: true });
  const onSubmit = handleSubmit(async (v) => { await add.mutateAsync(v); router.back(); });
  return (
    <Screen title={t("family.addCondition")}>
      {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
      <FormInput control={control} name="name" label={t("family.conditionName")} />
      <FormChips control={control} name="kind" label={t("family.kind")} options={CONDITION_KINDS.map((k) => ({ value: k, label: t(`conditionKinds.${k}`) }))} />
      <FormDate control={control} name="diagnosed_date" label={t("family.diagnosed")} optional maximumDate={new Date()} />
      <FormToggle control={control} name="is_active" label={t("family.active")} />
      <FormDate control={control} name="resolved_date" label={t("family.resolved")} optional maximumDate={new Date()} />
      <FormInput control={control} name="notes" label={t("family.notes")} optional multiline />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
