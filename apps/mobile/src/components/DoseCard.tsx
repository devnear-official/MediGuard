import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import { useLogDose, type TodayDose } from "@/api/medications";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";
import { Text } from "./ui";

/** One scheduled dose with big Take / Skip targets (designed for older users and one-handed use). */
export function DoseCard({ dose, canEdit = true }: { dose: TodayDose; canEdit?: boolean }) {
  const { t, time } = useT();
  const log = useLogDose();
  const m = dose.medication;
  const done = dose.status === "taken" || dose.status === "skipped";
  const overdue = dose.status === "due";

  const set = (status: "taken" | "skipped" | null) =>
    log.mutate({ medication_id: m.id, scheduled_for: dose.at.toISOString(), status, logId: dose.logId });

  return (
    <View
      className={`mb-2 flex-row items-center rounded-2xl border p-3 ${
        dose.status === "taken" ? "border-success-50 bg-success-50" : overdue ? "border-warning-50 bg-warning-50" : "border-line bg-card"
      }`}
      accessibilityLabel={`${m.name}, ${time(dose.localTime)}, ${t(`medicines.${dose.status === "taken" ? "taken" : dose.status === "skipped" ? "skipped" : "markTaken"}`)}`}
    >
      <View className="mr-3 w-[62px] items-center">
        <Text variant="label" weight="bold" tone={overdue ? "warning" : "brand"}>{time(dose.localTime)}</Text>
      </View>
      <View className="flex-1">
        <Text weight="semibold" numberOfLines={1}>{m.name}{m.strength ? ` ${m.strength}` : ""}</Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {`${m.dose_amount} ${m.dose_unit}`}{m.instructions ? ` · ${m.instructions}` : ""}
        </Text>
      </View>
      {done ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t("medicines.undo")} disabled={!canEdit} onPress={() => set(null)}
          className="min-h-[44px] flex-row items-center rounded-xl px-2">
          <Ionicons name={dose.status === "taken" ? "checkmark-circle" : "remove-circle"} size={26}
            color={dose.status === "taken" ? colors.success[600] : colors.ink[400]} />
          <Text variant="caption" tone="muted" className="ml-1">{t(`medicines.${dose.status}`)}</Text>
        </Pressable>
      ) : canEdit ? (
        <View className="flex-row gap-2">
          <Pressable accessibilityRole="button" accessibilityLabel={`${t("medicines.markSkipped")} ${m.name}`} onPress={() => set("skipped")}
            className="h-12 w-12 items-center justify-center rounded-xl border border-line bg-card active:bg-surface">
            <Ionicons name="close" size={22} color={colors.ink[500]} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`${t("medicines.markTaken")} ${m.name}`} onPress={() => set("taken")}
            className="h-12 min-w-[76px] flex-row items-center justify-center rounded-xl bg-teal-600 px-3 active:bg-teal-700">
            <Ionicons name="checkmark" size={20} color="#fff" />
            <Text variant="label" weight="semibold" tone="inverse" className="ml-1">{t("medicines.markTaken")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
