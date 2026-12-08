import { FACILITY_TYPES, type FacilityType } from "@medibox/shared";
import { useState } from "react";
import { View } from "react-native";
import { useHospitalsByDistrict, useNearbyHospitals } from "@/api/directory";
import { PlaceCard } from "@/components/PlaceCard";
import { Button, ChipGroup, EmptyState, ErrorState, Input, LoadingState, Notice, Screen, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useCurrentLocation } from "@/lib/location";

export default function Hospitals() {
  const { t } = useT();
  const [type, setType] = useState<FacilityType | null>(null);
  const [radius, setRadius] = useState(10);
  const [district, setDistrict] = useState("");
  const loc = useCurrentLocation();
  const nearby = useNearbyHospitals(loc.data, radius, type);
  const byDistrict = useHospitalsByDistrict(loc.error ? district : "", type);
  const useDistrict = !!loc.error;
  const q = useDistrict ? byDistrict : nearby;
  const rows = useDistrict
    ? (byDistrict.data ?? []).map((h) => ({ ...h, distance_km: null }))
    : nearby.data ?? [];

  return (
    <Screen title={t("explore.hospitals")} refreshing={q.isRefetching} onRefresh={() => { loc.refetch(); q.refetch(); }}>
      <Notice tone="danger" icon="call">{t("common.emergency999")}</Notice>
      <View className="mt-4">
        <ChipGroup value={type} onChange={(v) => setType(v === type ? null : (v as FacilityType))}
          options={FACILITY_TYPES.map((f) => ({ value: f, label: t(`places.facility.${f}`) }))} />
        {!useDistrict ? (
          <ChipGroup value={radius} onChange={(v) => setRadius(v as number)}
            options={[5, 10, 25, 50].map((r) => ({ value: r, label: t("places.radius", { n: r }) }))} />
        ) : (
          <>
            <Notice tone="warning">{t("errors.permissionLocation")}</Notice>
            <View className="mt-3"><Input label={t("places.useDistrict")} value={district} onChangeText={setDistrict} placeholder="Dhaka" /></View>
            <Button title={t("common.retry")} variant="ghost" size="sm" onPress={() => loc.refetch()} />
          </>
        )}
      </View>
      {loc.isLoading ? <LoadingState label={t("places.locating")} /> : q.isLoading && q.fetchStatus !== "idle" ? <LoadingState /> : q.error ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        useDistrict && district.trim().length < 2 ? <Text tone="muted" className="mt-6 text-center">{t("places.useDistrict")}</Text>
          : <EmptyState icon="business-outline" title={t("places.noResults")} />
      ) : (
        rows.map((h) => (
          <PlaceCard key={h.id} p={{
            ...h,
            badges: [
              ...(h.facility_type ? [{ label: t(`places.facility.${h.facility_type}`), tone: "brand" as const }] : []),
              ...(h.facility_type === "emergency" || h.emergency_phone ? [{ label: t("places.emergency"), tone: "danger" as const }] : []),
            ],
          }} />
        ))
      )}
    </Screen>
  );
}
