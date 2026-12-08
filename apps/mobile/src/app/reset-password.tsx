import { zodResolver } from "@hookform/resolvers/zod";
import { resetPasswordSchema } from "@medibox/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button, FormInput, LoadingState, Notice, Screen, Text } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

/** Deep link target: medibox://reset-password?code=… (PKCE recovery flow). */
export default function ResetPassword() {
  const { t } = useT();
  const { code } = useLocalSearchParams<{ code?: string }>();
  const [state, setState] = useState<"exchanging" | "ready" | "done" | "error">(code ? "exchanging" : "ready");
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useForm<z.infer<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  useEffect(() => {
    if (!code) return;
    supabase.auth.exchangeCodeForSession(code).then(({ error: e }) => setState(e ? "error" : "ready"));
  }, [code]);

  const onSubmit = handleSubmit(async ({ password }) => {
    const { error: e } = await supabase.auth.updateUser({ password });
    if (e) return setError(t(errorKey(e)));
    setState("done");
  });

  return (
    <Screen title={t("auth.resetTitle")}>
      {state === "exchanging" ? <LoadingState /> : null}
      {state === "error" ? <Notice tone="danger">{t("errors.generic")}</Notice> : null}
      {state === "done" ? (
        <>
          <Notice tone="success">{t("auth.passwordUpdated")}</Notice>
          <Button title={t("common.done")} className="mt-6" onPress={() => router.replace("/")} />
        </>
      ) : null}
      {state === "ready" ? (
        <>
          <Text variant="title" className="mb-6">{t("auth.newPassword")}</Text>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <FormInput control={control} name="password" label={t("auth.newPassword")} secureTextEntry autoComplete="new-password" />
          <FormInput control={control} name="confirmPassword" label={t("auth.confirmPassword")} secureTextEntry autoComplete="new-password" />
          <Button title={t("auth.updatePassword")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
        </>
      ) : null}
    </Screen>
  );
}
