import { BLOOD_GROUPS, bloodDonorSchema } from "@medibox/shared";
import { router } from "expo-router";
import { useEffect } from "react";
import { useDeleteDonor, useMyDonorProfile, useSaveDonor } from "@/api/directory";
import { Button, FormChips, FormDate, FormInput, FormToggle, LoadingState, Notice, Screen, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { useCurrentLocation } from "@/lib/location";

export default function RegisterDonor() {
  const { t } = useT();
  const me = useMyDonorProfile();
  const save = useSaveDonor();
  const remove = useDeleteDonor();
  const loc = useCurrentLocation();
  const { control, handleSubmit, reset, formState } = useZodForm(bloodDonorSchema, {
    district: "", phone: "", is_available: true, share_phone: false, consent: false as unknown as true,
  });

  useEffect(() => {
    const d = me.data;
    if (d) reset({
      blood_group: d.blood_group, district: d.district, upazila: d.upazila ?? undefined, phone: d.phone,
      last_donation_date: d.last_donation_date ?? undefined, is_available: d.is_available, share_phone: d.share_phone, consent: true,
    });
  }, [me.data, reset]);

  const onSubmit = handleSubmit(async (values) => {
    await save.mutateAsync({ values, coords: loc.data });
    router.back();
  });

  if (me.isLoading) return <LoadingState />;
  return (
    <Screen title={me.data ? t("blood.myDonor") : t("blood.register")}>
      {save.error ? <Notice tone="danger">{t(errorKey(save.error))}</Notice> : null}
      <FormChips control={control} name="blood_group" label={t("blood.group")} options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} />
      <FormInput control={control} name="district" label={t("blood.district")} />
      <FormInput control={control} name="upazila" label={t("blood.upazila")} optional />
      <FormInput control={control} name="phone" label={t("blood.phone")} keyboardType="phone-pad" placeholder="01XXXXXXXXX" />
      <FormDate control={control} name="last_donation_date" label={t("blood.lastDonation")} optional maximumDate={new Date()} />
      <FormToggle control={control} name="is_available" label={t("blood.available")} />
      <FormToggle control={control} name="share_phone" label={t("blood.sharePhone")} />
      <FormToggle control={control} name="consent" label={t("blood.consent")} />
      <Button title={t("common.save")} size="lg" className="mt-2" loading={formState.isSubmitting} onPress={() => onSubmit()} />
      {me.data ? (
        <Button title={t("common.delete")} variant="danger" className="mt-3" loading={remove.isPending}
          onPress={async () => { await remove.mutateAsync(); router.back(); }} />
      ) : null}
    </Screen>
  );
}
