import { router, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { useCatalogItem } from "@/api/directory";
import { Badge, Button, Card, Disclaimer, Divider, ErrorState, ListRow, LoadingState, Screen, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";

export default function CatalogItem() {
  const { t, lang, taka, date } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useCatalogItem(id);
  if (item.isLoading) return <LoadingState />;
  if (item.error || !item.data) return <ErrorState error={item.error} onRetry={() => item.refetch()} />;
  const c = item.data;
  const price = c.medicine_prices.find((p) => p.verified_at);
  const desc = lang === "bn" ? c.description_bn ?? c.description_en : c.description_en ?? c.description_bn;

  return (
    <Screen title={t("catalog.title")}>
      <Card>
        <Text variant="title">{c.brand_name} {c.strength ?? ""}</Text>
        <Text tone="muted">{c.dosage_form ?? ""}</Text>
        <View className="mt-2"><Badge label={c.is_verified ? t("common.verified") : t("common.unverified")} tone={c.is_verified ? "success" : "warning"} /></View>
        <Divider />
        <ListRow icon="flask-outline" title={c.generic_name} subtitle={t("catalog.generic")} />
        {c.manufacturer ? <ListRow icon="business-outline" title={c.manufacturer} subtitle={t("catalog.manufacturer")} /> : null}
        <ListRow icon="pricetag-outline" iconTone="teal"
          title={price ? `${taka(Number(price.unit_price))} ${t("catalog.perUnit")}` : t("catalog.noPrice")}
          subtitle={price ? t("catalog.priceDate", { date: date(price.effective_date) }) : undefined} />
      </Card>
      {desc ? (<><SectionTitle title={t("catalog.title")} /><Card><Text>{desc}</Text></Card></>) : null}
      <Text variant="caption" tone="muted" className="mt-3">{`${t("catalog.source")}: ${price?.source ?? c.source}`}</Text>
      <Button title={t("medicines.add")} icon="add" size="lg" className="mt-5"
        onPress={() => router.push({ pathname: "/(app)/medicines/new", params: { name: c.brand_name, catalog: c.id, generic: c.generic_name.toLowerCase(), strength: c.strength ?? "", form: c.dosage_form ?? "" } })} />
      <Disclaimer />
    </Screen>
  );
}
