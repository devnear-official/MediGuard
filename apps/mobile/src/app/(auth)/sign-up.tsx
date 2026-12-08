import { signUpSchema, type SignUpInput } from "@medibox/shared";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Button, FormInput, FormToggle, Notice, Screen, Text , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";

export default function SignUp() {
  const { t, lang } = useT();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const { control, handleSubmit, formState } = useZodForm(signUpSchema, { fullName: "", email: "", password: "", confirmPassword: "", acceptTerms: false as unknown as true });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const { data, error: e } = await supabase.auth.signUp({
      email: v.email,
      password: v.password,
      options: { data: { full_name: v.fullName, preferred_language: lang }, emailRedirectTo: Linking.createURL("/") },
    });
    if (e) return setError(t(errorKey({ code: e.code, message: e.message })));
    if (data.user && data.session) {
      await supabase.from("consents").insert([
        { user_id: data.user.id, consent_type: "terms", version: "1" },
        { user_id: data.user.id, consent_type: "privacy", version: "1" },
      ]);
    }
    if (!data.session) setDone(true); // email confirmation required
  });

  if (done) {
    return (
      <Screen>
        <View className="mt-10">
          <Notice tone="success">{t("auth.checkEmail")}</Notice>
          <Button title={t("auth.signIn")} className="mt-6" onPress={() => router.replace("/(auth)/sign-in")} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title" className="mb-6">{t("auth.createTitle")}</Text>
      {error ? <View className="mb-4"><Notice tone="danger">{error}</Notice></View> : null}
      <FormInput control={control} name="fullName" label={t("auth.fullName")} autoComplete="name" textContentType="name" />
      <FormInput control={control} name="email" label={t("auth.email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <FormInput control={control} name="password" label={t("auth.password")} secureTextEntry autoComplete="new-password" textContentType="newPassword" hint={t("validation.passwordLength")} />
      <FormInput control={control} name="confirmPassword" label={t("auth.confirmPassword")} secureTextEntry autoComplete="new-password" />
      <FormToggle control={control} name="acceptTerms" label={t("auth.acceptTerms")} />
      <Button title={t("auth.signUp")} size="lg" className="mt-4" loading={formState.isSubmitting} onPress={() => onSubmit()} />
    </Screen>
  );
}
