import { View } from "react-native";
import { useT } from "@/lib/i18n";
import { callNumber, openDirections } from "@/lib/location";
import { Badge, Button, Card, Text } from "./ui";

export interface Place {
  id: string | null;
  name_en: string | null;
  name_bn: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  phone: string | null;
  emergency_phone?: string | null;
  is_24_7: boolean | null;
  is_verified: boolean | null;
  distance_km?: number | null;
  badges?: { label: string; tone: "brand" | "teal" | "danger" | "warning" | "success" | "neutral" }[];
}

export function PlaceCard({ p }: { p: Place }) {
  const { t, lang, num } = useT();
  const name = (lang === "bn" ? p.name_bn ?? p.name_en : p.name_en ?? p.name_bn) ?? "";
  return (
    <Card className="mb-2">
      <View className="flex-row items-start">
        <View className="flex-1">
          <Text weight="semibold">{name}</Text>
          <Text variant="caption" tone="muted" numberOfLines={2}>{p.address}</Text>
        </View>
        {p.distance_km != null ? <Text variant="label" weight="semibold" tone="brand">{num(p.distance_km)} {t("common.km")}</Text> : null}
      </View>
      <View className="mt-2 flex-row flex-wrap gap-1.5">
        {p.badges?.map((b) => <Badge key={b.label} label={b.label} tone={b.tone} />)}
        {p.is_24_7 ? <Badge label={t("places.open247")} tone="success" /> : null}
        {!p.is_verified ? <Badge label={t("common.unverified")} tone="warning" /> : null}
      </View>
      <View className="mt-3 flex-row gap-2">
        {p.emergency_phone || p.phone ? (
          <Button title={t("common.call")} size="sm" icon="call-outline" variant="secondary" className="flex-1"
            onPress={() => callNumber((p.emergency_phone ?? p.phone)!)} />
        ) : null}
        {p.latitude != null && p.longitude != null ? (
          <Button title={t("common.directions")} size="sm" icon="navigate-outline" variant="outline" className="flex-1"
            onPress={() => openDirections(p.latitude!, p.longitude!, name)} />
        ) : null}
      </View>
    </Card>
  );
}
