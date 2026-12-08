import { EXPENSE_CATEGORIES, expenseSchema } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useActiveMember } from "@/api/members";
import { useAddExpense } from "@/api/misc";
import { Button, FormChips, FormDate, FormInput, Notice, Screen, todayIso, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";

export default function NewExpense() {
  const { t } = useT();
  const { member: memberParam } = useLocalSearchParams<{ member?: string }>();
  const { member, members } = useActiveMember();
  const add = useAddExpense();
  const { control, handleSubmit, formState } = useZodForm(expenseSchema, {
    family_member_id: memberParam ?? member?.id ?? "", category: "medicine", amount: "", expense_date: todayIso(),
  });
  const onSubmit = handleSubmit(async (v) => { await add.mutateAsync(v); router.back(); });
  return (
    <Screen title={t("expenses.add")}>
      {add.error ? <Notice tone="danger">{t(errorKey(add.error))}</Notice> : null}
      <FormChips control={control} name="family_member_id" label={t("family.title")} options={members.map((m) => ({ value: m.id, label: m.full_name }))} />
      <FormInput control={control} name="amount" label={t("expenses.amount")} keyboardType="decimal-pad" />
      <FormChips control={control} name="category" label={t("expenses.category")} options={EXPENSE_CATEGORIES.map((c) => ({ value: c, label: t(`expenses.categories.${c}`) }))} />
      <FormDate control={control} name="expense_date" label={t("records.date")} maximumDate={new Date()} />
      <FormInput control={control} name="vendor" label={t("expenses.vendor")} optional />
      <FormInput control={control} name="description" label={t("records.description")} optional />
      <Button title={t("common.save")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
