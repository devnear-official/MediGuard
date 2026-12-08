import { complaintSchema } from "@medibox/shared";
import { useLocalSearchParams } from "expo-router";
import { useSendComplaint } from "@/api/misc";
import { Button, FormInput, Notice, Screen, useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useUserId } from "@/stores/auth";
import { useMutation } from "@tanstack/react-query";

export default function Feedback() {
  const { t } = useT();
  const { entity, id } = useLocalSearchParams<{ entity?: string; id?: string }>();
  const userId = useUserId();
  const send = useSendComplaint();
  // Reports about specific content (e.g. a blood request) carry a reference for moderators.
  const report = useMutation({
    mutationFn: async (v: { subject: string; body: string }) => {
      const { error } = await supabase.from("user_complaints").insert({ ...v, user_id: userId!, related_entity: entity, related_id: id });
      if (error) throw error;
    },
  });
  const m = entity ? report : send;
  const { control, handleSubmit, formState, reset } = useZodForm(complaintSchema, { subject: entity ? `Report: ${entity}` : "", body: "" });
  const onSubmit = handleSubmit(async (v) => { await m.mutateAsync(v); reset({ subject: "", body: "" }); });

  return (
    <Screen title={entity ? t("blood.report") : t("settings.sendFeedback")}>
      {m.isSuccess ? <Notice tone="success">{t("settings.feedbackSent")}</Notice> : null}
      {m.error ? <Notice tone="danger">{t(errorKey(m.error))}</Notice> : null}
      <FormInput control={control} name="subject" label={t("settings.subject")} />
      <FormInput control={control} name="body" label={t("settings.message")} multiline />
      <Button title={t("settings.sendFeedback")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
