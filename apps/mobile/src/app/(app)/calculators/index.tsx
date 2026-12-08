import { router } from "expo-router";
import { View } from "react-native";
import { Card, Disclaimer, Divider, ListRow, Screen, type IconName } from "@/components/ui";
import { useT, type TranslationKey } from "@/lib/i18n";

const ITEMS: { kind: string; label: TranslationKey; icon: IconName }[] = [
  { kind: "bmi", label: "calculators.bmi", icon: "body-outline" },
  { kind: "ibw", label: "calculators.ibw", icon: "barbell-outline" },
  { kind: "energy", label: "calculators.tdee", icon: "flame-outline" },
  { kind: "water", label: "calculators.water", icon: "water-outline" },
  { kind: "pregnancy", label: "calculators.pregnancy", icon: "heart-circle-outline" },
  { kind: "growth", label: "calculators.growth", icon: "trending-up-outline" },
];

export default function Calculators() {
  const { t } = useT();
  return (
    <Screen title={t("calculators.title")}>
      <Card className="py-1">
        {ITEMS.map((i, idx) => (
          <View key={i.kind}>
            {idx > 0 ? <Divider /> : null}
            <ListRow icon={i.icon} title={t(i.label)} onPress={() => router.push(`/(app)/calculators/${i.kind}`)} />
          </View>
        ))}
      </Card>
      <Disclaimer />
    </Screen>
  );
}
