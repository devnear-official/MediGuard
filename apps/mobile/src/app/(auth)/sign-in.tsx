import Ionicons from "@expo/vector-icons/Ionicons";
import { signInSchema, type SignInInput } from "@medibox/shared";
import { Link } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { Button, FormInput, Notice, Screen, Text , useZodForm } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "@/stores/app";
import { colors } from "@/theme/tokens";

export default function SignIn() {
  const { t, lang } = useT();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const [error, setError] = useState<string | null>(null);
  const { control, handleSubmit, formState } = useZodForm(signInSchema, { email: "", password: "" });

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword(v);
    if (e) setError(t(errorKey({ code: e.code, message: e.message, status: e.status })));
  });

  return (
    <Screen edges={["top", "bottom"]}>
      <View className="mt-2 flex-row justify-end">
        <Pressable accessibilityRole="button" onPress={() => setLanguage(lang === "bn" ? "en" : "bn")} className="min-h-[44px] justify-center px-2">
          <Text variant="label" tone="brand">{lang === "bn" ? "English" : "বাংলা"}</Text>
        </Pressable>
      </View>
      <View className="mb-8 mt-6">
        <View className="mb-5 h-16 w-16 items-center justify-center rounded-3xl bg-brand-700">
          <Ionicons name="medkit" size={32} color="#fff" />
        </View>
        <Text variant="display">{t("auth.welcomeBack")}</Text>
        <Text tone="muted" className="mt-1">{t("app.tagline")}</Text>
      </View>
      {error ? <View className="mb-4"><Notice tone="danger">{error}</Notice></View> : null}
      <FormInput control={control} name="email" label={t("auth.email")} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
      <FormInput control={control} name="password" label={t("auth.password")} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={() => onSubmit()} />
      <Link href="/(auth)/forgot-password" asChild>
        <Pressable accessibilityRole="link" className="mb-6 min-h-[44px] justify-center self-end">
          <Text variant="label" tone="brand">{t("auth.forgotPassword")}</Text>
        </Pressable>
      </Link>
      <Button title={t("auth.signIn")} size="lg" loading={formState.isSubmitting} onPress={() => onSubmit()} />
      <View className="mt-8 flex-row items-center justify-center">
        <Text tone="muted">{t("auth.noAccount")} </Text>
        <Link href="/(auth)/sign-up" asChild>
          <Pressable accessibilityRole="link" className="min-h-[44px] justify-center">
            <Text weight="semibold" tone="brand">{t("auth.signUp")}</Text>
          </Pressable>
        </Link>
      </View>
      <View className="mt-10 flex-row items-center justify-center">
        <Ionicons name="lock-closed" size={14} color={colors.ink[400]} />
        <Text variant="caption" tone="muted" className="ml-1">{t("common.emergency999")}</Text>
      </View>
    </Screen>
  );
}
