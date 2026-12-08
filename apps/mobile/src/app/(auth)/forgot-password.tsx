import { zodResolver } from "@hookform/resolvers/zod";
import { forgotPasswordSchema } from "@medibox/shared";
import * as Linking from "expo-linking";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { View } from "react-native";
import type { z } from "zod";
import { Button, FormInput, Notice, Screen, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function ForgotPassword() {
  const { t } = useT();
  const [sent, setSent] = useState(false);
  const { control, handleSubmit, formState } = useForm<z.infer<typeof forgotPasswordSchema>>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const onSubmit = handleSubmit(async ({ email }) => {
    // Same response whether or not the account exists (no account enumeration).
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: Linking.createURL("/reset-password") });
    setSent(true);
  });
  return (
    <Screen>
      <Text variant="title" className="mb-6">{t("auth.resetTitle")}</Text>
      {sent ? (
        <Notice tone="success">{t("auth.resetSent")}</Notice>
      ) : (
        <View>
          <FormInput control={control} name="email" label={t("auth.email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Button title={t("auth.sendLink")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
        </View>
      )}
    </Screen>
  );
}
