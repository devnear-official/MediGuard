import { doctorVisitSchema, type DoctorVisitInput } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useAddVisit, useVisits } from "@/api/records";
import { Button, Card, Divider, FormDate, FormInput, ListRow, Notice, Screen, SectionTitle, todayIso , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

/** Doctor visit records (with optional follow-up date → server reminder the day before). */
export default function Visits() {
  const { t, date, taka } = useT();
  const { member } = useLocalSearchParams<{ member: string }>();
  const visits = useVisits(member);
  const add = useAddVisit();
  const { control, handleSubmit, reset, formState } = useZodForm(doctorVisitSchema, { family_member_id: member, doctor_name: "", visit_date: todayIso() });
  const onSubmit = handleSubmit(async (v) => {
    await add.mutateAsync(v);
    reset({ family_member_id: member, doctor_name: "", visit_date: todayIso() });
  });

  return (
    <Screen title={t("records.visits")}>
      {visits.data?.length ? (
        <Card className="mb-2 py-1">
          {visits.data.map((v, i) => (
            <View key={v.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow icon="medkit-outline" title={v.doctor_name}
                subtitle={[date(v.visit_date), v.specialty, v.facility_name, v.fee ? taka(Number(v.fee)) : null,
                  v.follow_up_date ? `${t("records.followUp")}: ${date(v.follow_up_date)}` : null].filter(Boolean).join(" · ")} />
            </View>
          ))}
        </Card>
      ) : null}
      <SectionTitle title={t("records.addVisit")} />
      {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
      <FormInput control={control} name="doctor_name" label={t("records.doctor")} />
      <FormInput control={control} name="specialty" label={t("records.specialty")} optional />
      <FormInput control={control} name="facility_name" label={t("records.facility")} optional />
      <FormDate control={control} name="visit_date" label={t("records.date")} />
      <FormInput control={control} name="reason" label={t("records.reason")} optional multiline />
      <FormDate control={control} name="follow_up_date" label={t("records.followUp")} optional minimumDate={new Date()} />
      <FormInput control={control} name="fee" label={t("records.fee")} keyboardType="decimal-pad" optional />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
      <Button title={t("common.done")} variant="ghost" className="mt-2" onPress={() => router.back()} />
    </Screen>
  );
}
