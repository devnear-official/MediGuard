import Ionicons from "@expo/vector-icons/Ionicons";
import type { Language } from "@medibox/shared";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, Text, type IconName } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";
import { colors } from "@/theme/tokens";

const SLIDES: { icon: IconName; title: "onboarding.title1" | "onboarding.title2" | "onboarding.title3"; body: "onboarding.body1" | "onboarding.body2" | "onboarding.body3"; bg: string }[] = [
  { icon: "people", title: "onboarding.title1", body: "onboarding.body1", bg: "bg-brand-50" },
  { icon: "alarm", title: "onboarding.title2", body: "onboarding.body2", bg: "bg-teal-50" },
  { icon: "document-text", title: "onboarding.title3", body: "onboarding.body3", bg: "bg-brand-50" },
];

export default function Onboarding() {
  const { t } = useT();
  const [step, setStep] = useState(-1); // -1 = language choice
  const { language, setLanguage, completeOnboarding } = useAppStore();

  if (step === -1) {
    return (
      <SafeAreaView className="flex-1 bg-brand-700 px-6">
        <View className="flex-1 justify-center">
          <View className="mb-6 h-20 w-20 items-center justify-center rounded-3xl bg-white/15">
            <Ionicons name="medkit" size={40} color="#fff" />
          </View>
          <Text variant="display" tone="inverse">মেডিবক্স · MediBox</Text>
          <Text variant="heading" tone="inverse" weight="regular" className="mt-2 opacity-90">
            আপনার পরিবারের স্বাস্থ্য, এক জায়গায়।{"\n"}Your Family's Health, All in One Place.
          </Text>
        </View>
        <Text variant="label" tone="inverse" className="mb-3 opacity-90">ভাষা বেছে নিন · Choose your language</Text>
        {(["bn", "en"] as Language[]).map((l) => (
          <Pressable
            key={l}
            accessibilityRole="radio"
            accessibilityState={{ checked: language === l }}
            onPress={() => setLanguage(l)}
            className={`mb-3 min-h-[56px] flex-row items-center rounded-2xl border-2 px-5 ${language === l ? "border-white bg-white" : "border-white/30"}`}
          >
            <Text variant="heading" tone={language === l ? "brand" : "inverse"} className="flex-1">{l === "bn" ? "বাংলা" : "English"}</Text>
            {language === l ? <Ionicons name="checkmark-circle" size={24} color={colors.brand[700]} /> : null}
          </Pressable>
        ))}
        <Button title={t("common.next")} variant="teal" size="lg" className="mb-6 mt-3" onPress={() => setStep(0)} />
      </SafeAreaView>
    );
  }

  const slide = SLIDES[step]!;
  const last = step === SLIDES.length - 1;
  return (
    <SafeAreaView className="flex-1 bg-surface px-6">
      <View className="flex-row justify-end pt-2">
        <Button title={t("common.skip")} variant="ghost" size="sm" onPress={completeOnboarding} />
      </View>
      <View className="flex-1 items-center justify-center">
        <View className={`mb-10 h-44 w-44 items-center justify-center rounded-[48px] ${slide.bg}`}>
          <Ionicons name={slide.icon} size={84} color={step === 1 ? colors.teal[600] : colors.brand[700]} />
        </View>
        <Text variant="title" className="text-center">{t(slide.title)}</Text>
        <Text tone="muted" className="mt-3 text-center">{t(slide.body)}</Text>
      </View>
      <View className="mb-6 flex-row justify-center gap-2">
        {SLIDES.map((_, i) => (
          <View key={i} className={`h-2 rounded-full ${i === step ? "w-6 bg-brand-700" : "w-2 bg-line"}`} />
        ))}
      </View>
      <Button
        title={last ? t("onboarding.getStarted") : t("common.next")}
        size="lg"
        className="mb-6"
        onPress={() => (last ? completeOnboarding() : setStep(step + 1))}
      />
    </SafeAreaView>
  );
}
