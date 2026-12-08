import { BLOOD_GROUPS, bloodRequestSchema } from "@medibox/shared";
import { router } from "expo-router";
import { z } from "zod";
import { useCreateBloodRequest } from "@/api/directory";
import { Button, FormChips, FormDate, FormInput, Notice, Screen, todayIso, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

// The form collects a date; the API expects a timestamp (end of that day, Dhaka time).
const formSchema = bloodRequestSchema.extend({ needed_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "validation.date") });

export default function BloodRequest() {
  const { t } = useT();
  const create = useCreateBloodRequest();
  const { control, handleSubmit, formState } = useZodForm(formSchema, {
    units_needed: "1", hospital_name: "", district: "", contact_phone: "", needed_by: todayIso(),
  });
  const onSubmit = handleSubmit(async (v) => {
    await create.mutateAsync({ ...v, needed_by: new Date(`${v.needed_by}T23:59:00+06:00`).toISOString() });
    router.back();
  });

  return (
    <Screen title={t("blood.request")}>
      <Notice tone="danger" icon="call">{t("common.emergency999")}</Notice>
      {create.error ? <Notice tone="danger">{t(errorKey(create.error))}</Notice> : null}
      <FormChips control={control} name="blood_group" label={t("blood.group")} options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} />
      <FormInput control={control} name="units_needed" label={t("blood.units")} keyboardType="number-pad" />
      <FormInput control={control} name="hospital_name" label={t("blood.hospital")} />
      <FormInput control={control} name="district" label={t("blood.district")} />
      <FormDate control={control} name="needed_by" label={t("blood.neededBy")} minimumDate={new Date()} />
      <FormInput control={control} name="contact_phone" label={t("blood.phone")} keyboardType="phone-pad" placeholder="01XXXXXXXXX" />
      <FormInput control={control} name="patient_note" label={t("blood.note")} optional multiline />
      <Button title={t("blood.request")} size="lg" variant="danger" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
