import { useState } from "react";
import { View } from "react-native";
import { useNearbyPharmacies } from "@/api/directory";
import { PlaceCard } from "@/components/PlaceCard";
import { Button, ChipGroup, EmptyState, ErrorState, LoadingState, Notice, Screen, ToggleRow } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useCurrentLocation } from "@/lib/location";

export default function Pharmacies() {
  const { t } = useT();
  const [radius, setRadius] = useState(3);
  const [open247, setOpen247] = useState(false);
  const loc = useCurrentLocation();
  const q = useNearbyPharmacies(loc.data, radius, open247);

  return (
    <Screen title={t("explore.pharmacies")} refreshing={q.isRefetching} onRefresh={() => { loc.refetch(); q.refetch(); }}>
      <ChipGroup value={radius} onChange={(v) => setRadius(v as number)} options={[1, 3, 5, 10].map((r) => ({ value: r, label: t("places.radius", { n: r }) }))} />
      <ToggleRow label={t("places.open247")} value={open247} onChange={setOpen247} />
      <View className="mt-2" />
      {loc.isLoading ? <LoadingState label={t("places.locating")} /> : loc.error ? (
        <>
          <Notice tone="warning">{t("errors.permissionLocation")}</Notice>
          <Button title={t("common.retry")} variant="outline" className="mt-3" onPress={() => loc.refetch()} />
        </>
      ) : q.isLoading ? <LoadingState /> : q.error ? <ErrorState error={q.error} onRetry={() => q.refetch()} /> : !q.data?.length ? (
        <EmptyState icon="storefront-outline" title={t("places.noResults")} />
      ) : (
        q.data.map((p) => (
          <PlaceCard key={p.id} p={{
            ...p,
            badges: [
              ...(p.in_stock ? [{ label: t("places.inStock"), tone: "teal" as const }] : []),
              ...(!p.hours_verified && !p.is_24_7 ? [{ label: t("places.hoursUnknown"), tone: "neutral" as const }] : []),
            ],
          }} />
        ))
      )}
    </Screen>
  );
}
