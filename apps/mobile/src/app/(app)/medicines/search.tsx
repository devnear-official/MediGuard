import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useDeferredValue, useState } from "react";
import { FlatList, Pressable, TextInput, View } from "react-native";
import { useMedicineSearch } from "@/api/directory";
import { Badge, EmptyState, ErrorState, LoadingState, Screen, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

export default function MedicineSearch() {
  const { t, taka } = useT();
  const [q, setQ] = useState("");
  const deferred = useDeferredValue(q);
  const res = useMedicineSearch(deferred);

  return (
    <Screen title={t("medicines.searchCatalog")} scroll={false}>
      <View className="min-h-[50px] flex-row items-center rounded-xl border border-line bg-card px-3">
        <Ionicons name="search" size={18} color={colors.ink[400]} />
        <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Napa, Paracetamol…" placeholderTextColor={colors.ink[400]}
          accessibilityLabel={t("common.search")} className="ml-2 flex-1 text-[16px] text-ink-900" style={{ fontFamily: "HindSiliguri_400Regular" }} />
      </View>
      {deferred.trim().length < 2 ? (
        <Text tone="muted" className="mt-6 text-center">{t("catalog.typeToSearch")}</Text>
      ) : res.isLoading ? <LoadingState /> : res.error ? <ErrorState error={res.error} onRetry={() => res.refetch()} /> : (
        <FlatList
          data={res.data ?? []}
          keyExtractor={(i) => i.id ?? ""}
          contentContainerClassName="pb-10 pt-3"
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<EmptyState icon="search-outline" title={t("catalog.noResults")} />}
          renderItem={({ item }) => (
            <Pressable accessibilityRole="button" onPress={() => router.push(`/(app)/medicines/catalog/${item.id}`)}
              className="mb-2 rounded-2xl border border-line bg-card p-3 active:bg-surface">
              <View className="flex-row items-center justify-between">
                <Text weight="semibold" className="flex-1">{item.brand_name} {item.strength ?? ""}</Text>
                {item.unit_price != null ? <Text weight="semibold" tone="teal">{taka(Number(item.unit_price))}</Text> : null}
              </View>
              <Text variant="caption" tone="muted">{item.generic_name} · {item.dosage_form ?? ""} · {item.manufacturer ?? ""}</Text>
              {!item.is_verified ? <View className="mt-1"><Badge label={t("common.unverified")} tone="warning" /></View> : null}
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
