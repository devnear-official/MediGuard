import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OfflineBanner, Text, type IconName } from "@/components/ui";
import { useT, type TranslationKey } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

type Item = { icon: IconName; label: TranslationKey; href: Href; color: string; bg: string };
const SECTIONS: { title: TranslationKey; items: Item[] }[] = [
  {
    title: "explore.care",
    items: [
      { icon: "business", label: "explore.hospitals", href: "/(app)/hospitals", color: colors.brand[700], bg: "bg-brand-50" },
      { icon: "storefront", label: "explore.pharmacies", href: "/(app)/pharmacies", color: colors.teal[600], bg: "bg-teal-50" },
      { icon: "water", label: "explore.blood", href: "/(app)/blood", color: colors.danger[600], bg: "bg-danger-50" },
      { icon: "qr-code", label: "explore.emergency", href: "/(app)/emergency", color: colors.danger[700], bg: "bg-danger-50" },
    ],
  },
  {
    title: "explore.tools",
    items: [
      { icon: "calendar", label: "appointments.title", href: "/(app)/appointments", color: colors.warning[700], bg: "bg-warning-50" },
      { icon: "chatbubble-ellipses", label: "explore.assistant", href: "/(app)/assistant", color: colors.brand[600], bg: "bg-brand-50" },
      { icon: "flask", label: "explore.labs", href: "/(app)/labs", color: colors.teal[700], bg: "bg-teal-50" },
      { icon: "pulse", label: "explore.tracking", href: "/(app)/tracking", color: colors.brand[700], bg: "bg-brand-50" },
      { icon: "calculator", label: "explore.calculators", href: "/(app)/calculators", color: colors.warning[700], bg: "bg-warning-50" },
      { icon: "time", label: "explore.timeline", href: "/(app)/timeline", color: colors.brand[600], bg: "bg-brand-50" },
      { icon: "clipboard", label: "explore.visitPrep", href: "/(app)/visit-prep", color: colors.teal[600], bg: "bg-teal-50" },
      { icon: "wallet", label: "explore.wallet", href: "/(app)/wallet", color: colors.brand[700], bg: "bg-brand-50" },
      { icon: "cash", label: "explore.expenses", href: "/(app)/expenses", color: colors.success[700], bg: "bg-success-50" },
    ],
  },
  {
    title: "explore.community",
    items: [{ icon: "book", label: "explore.articles", href: "/(app)/articles", color: colors.brand[700], bg: "bg-brand-50" }],
  },
];

export default function Explore() {
  const { t } = useT();
  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-surface">
      <OfflineBanner />
      <ScrollView contentContainerClassName="px-4 pb-10 pt-3">
        <Text variant="title" className="mb-2">{t("explore.title")}</Text>
        {SECTIONS.map((s) => (
          <View key={s.title} className="mt-4">
            <Text variant="label" tone="muted" className="mb-2">{t(s.title)}</Text>
            <View className="flex-row flex-wrap justify-between gap-y-3">
              {s.items.map((i) => (
                <Pressable key={i.label} accessibilityRole="button" onPress={() => router.push(i.href)}
                  className="w-[48.5%] min-h-[96px] rounded-2xl border border-line bg-card p-3 active:bg-surface">
                  <View className={`h-11 w-11 items-center justify-center rounded-xl ${i.bg}`}>
                    <Ionicons name={i.icon} size={22} color={i.color} />
                  </View>
                  <Text variant="label" weight="semibold" className="mt-2">{t(i.label)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}
