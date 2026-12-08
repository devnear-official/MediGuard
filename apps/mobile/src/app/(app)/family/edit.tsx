import { BLOOD_GROUPS, familyMemberSchema, RELATIONSHIP_TYPES, SEXES, type FamilyMemberInput } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Alert } from "react-native";
import { useDeleteMember, useMember, useSaveMember } from "@/api/members";
import { Button, FormChips, FormDate, FormInput, LoadingState, Notice, Screen , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";

export default function EditMember() {
  const { t } = useT();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useMember(id);
  const save = useSaveMember();
  const del = useDeleteMember();
  const setActive = useAppStore((s) => s.setActiveMember);
  const { control, handleSubmit, reset, formState } = useZodForm(familyMemberSchema, { full_name: "", relationship: "spouse", sex: "unspecified" });

  useEffect(() => {
    const m = existing.data;
    if (m) reset({
      full_name: m.full_name, relationship: m.relationship, sex: m.sex,
      date_of_birth: m.date_of_birth ?? undefined, blood_group: m.blood_group ?? undefined,
      height_cm: m.height_cm ?? undefined, notes: m.notes ?? undefined,
    });
  }, [existing.data, reset]);

  const isSelf = existing.data?.relationship === "self";
  const onSubmit = handleSubmit(async (values) => {
    const m = await save.mutateAsync({ id, values });
    setActive(m.id);
    router.back();
  });

  const onDelete = () =>
    Alert.alert(t("common.delete"), t("family.deleteConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.delete"), style: "destructive", onPress: async () => { await del.mutateAsync(id!); router.dismissAll(); } },
    ]);

  if (id && existing.isLoading) return <LoadingState />;

  return (
    <Screen title={id ? t("family.edit") : t("family.add")}>
      {save.error ? <Notice tone="danger">{t(errorKey(save.error))}</Notice> : null}
      <FormInput control={control} name="full_name" label={t("auth.fullName")} autoComplete="name" />
      {!isSelf ? (
        <FormChips control={control} name="relationship" label={t("family.relationship")}
          options={RELATIONSHIP_TYPES.filter((r) => r !== "self").map((r) => ({ value: r, label: t(`relationships.${r}`) }))} />
      ) : null}
      <FormDate control={control} name="date_of_birth" label={t("family.dob")} optional maximumDate={new Date()} />
      <FormChips control={control} name="sex" label={t("family.sex")} options={SEXES.map((s) => ({ value: s, label: t(`sexes.${s}`) }))} />
      <FormChips control={control} name="blood_group" label={t("family.bloodGroup")} options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} />
      <FormInput control={control} name="height_cm" label={t("family.height")} keyboardType="decimal-pad" optional />
      <FormInput control={control} name="notes" label={t("family.notes")} multiline optional />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
      {id && !isSelf ? <Button title={t("common.delete")} variant="danger" className="mt-3" loading={del.isPending} onPress={onDelete} /> : null}
    </Screen>
  );
}
