import { ALLERGEN_TYPES, ALLERGY_SEVERITIES, allergySchema, type AllergyInput } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useAddAllergy } from "@/api/members";
import { Button, FormChips, FormDate, FormInput, Notice, Screen , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

export default function AddAllergy() {
  const { t } = useT();
  const { member } = useLocalSearchParams<{ member: string }>();
  const add = useAddAllergy();
  const { control, handleSubmit, formState } = useZodForm(allergySchema, { family_member_id: member, allergen: "", allergen_type: "drug", severity: "moderate" });
  const onSubmit = handleSubmit(async (v) => { await add.mutateAsync(v); router.back(); });
  return (
    <Screen title={t("family.addAllergy")}>
      {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
      <FormInput control={control} name="allergen" label={t("family.allergen")} />
      <FormChips control={control} name="allergen_type" label={t("family.allergenType")} options={ALLERGEN_TYPES.map((a) => ({ value: a, label: t(`allergenTypes.${a}`) }))} />
      <FormChips control={control} name="severity" label={t("family.severity")} options={ALLERGY_SEVERITIES.map((s) => ({ value: s, label: t(`severity.${s}`) }))} />
      <FormInput control={control} name="reaction" label={t("family.reaction")} optional multiline />
      <FormDate control={control} name="noted_date" label={t("records.date")} optional maximumDate={new Date()} />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
