import Ionicons from "@expo/vector-icons/Ionicons";
import { BLOOD_GROUPS, type BloodGroup } from "@medibox/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { useBloodRequests, useDonorSearch, useMyDonorProfile, useRevealDonor, useUpdateBloodRequest } from "@/api/directory";
import { Badge, Button, Card, ChipGroup, EmptyState, ErrorState, Input, LoadingState, Screen, SectionTitle, Text, ToggleRow } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { callNumber, useCurrentLocation } from "@/lib/location";
import { useUserId } from "@/stores/auth";
import { colors } from "@/theme/tokens";

export default function Blood() {
  const { t, date, num } = useT();
  const userId = useUserId();
  const [tab, setTab] = useState<"find" | "requests">("find");
  const [group, setGroup] = useState<BloodGroup | null>(null);
  const [district, setDistrict] = useState("");
  const [compatible, setCompatible] = useState(true);
  const loc = useCurrentLocation(tab === "find");
  const donors = useDonorSearch({ group, district, compatible, coords: loc.data });
  const reveal = useRevealDonor();
  const requests = useBloodRequests();
  const updateReq = useUpdateBloodRequest();
  const me = useMyDonorProfile();

  const contact = async (donorId: string) => {
    try {
      const r = await reveal.mutateAsync(donorId);
      if (r.phone) {
        Alert.alert(t("blood.contact"), `${t("blood.contactSent")}\n\n${r.phone}`, [
          { text: t("common.close") }, { text: t("common.call"), onPress: () => callNumber(r.phone!) },
        ]);
      } else Alert.alert(t("blood.contact"), t("blood.phoneHidden"));
    } catch (e) {
      Alert.alert(t(errorKey(e)));
    }
  };

  return (
    <Screen title={t("blood.title")}>
      <View className="flex-row gap-2">
        <Button title={me.data ? t("blood.myDonor") : t("blood.register")} icon="heart-outline" variant={me.data ? "outline" : "teal"} size="sm" className="flex-1"
          onPress={() => router.push("/(app)/blood/register")} />
        <Button title={t("blood.request")} icon="megaphone-outline" variant="danger" size="sm" className="flex-1" onPress={() => router.push("/(app)/blood/request")} />
      </View>

      <View className="mt-4 flex-row rounded-xl bg-line/60 p-1" accessibilityRole="tablist">
        {(["find", "requests"] as const).map((k) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} onPress={() => setTab(k)}
            className={`min-h-[42px] flex-1 items-center justify-center rounded-lg ${tab === k ? "bg-card" : ""}`}>
            <Text variant="label" weight="semibold" tone={tab === k ? "danger" : "muted"}>{k === "find" ? t("blood.find") : t("blood.requests")}</Text>
          </Pressable>
        ))}
      </View>

      {tab === "find" ? (
        <View className="mt-4">
          <ChipGroup label={t("blood.group")} value={group} onChange={(v) => setGroup(v as BloodGroup)} options={BLOOD_GROUPS.map((b) => ({ value: b, label: b }))} />
          <Input label={t("blood.district")} value={district} onChangeText={setDistrict} optional placeholder="Dhaka" />
          <ToggleRow label={t("blood.compatible")} value={compatible} onChange={setCompatible} />
          {!group ? null : donors.isLoading ? <LoadingState /> : donors.error ? <ErrorState error={donors.error} onRetry={() => donors.refetch()} /> : !donors.data?.length ? (
            <EmptyState icon="water-outline" title={t("blood.noDonors")} />
          ) : (
            donors.data.map((d) => (
              <Card key={d.donor_id} className="mb-2 flex-row items-center">
                <View className="mr-3 h-12 w-12 items-center justify-center rounded-2xl bg-danger-50">
                  <Text weight="bold" tone="danger">{d.blood_group}</Text>
                </View>
                <View className="flex-1">
                  <Text weight="semibold">{[d.upazila, d.district].filter(Boolean).join(", ")}</Text>
                  <View className="mt-1 flex-row flex-wrap gap-1">
                    {d.approx_distance_km != null ? <Badge label={`~${num(d.approx_distance_km, 0)} ${t("common.km")}`} /> : null}
                    <Badge label={d.likely_eligible ? t("blood.likelyEligible") : t("blood.recentlyDonated")} tone={d.likely_eligible ? "success" : "warning"} />
                    {d.months_since_donation != null ? <Badge label={t("blood.monthsAgo", { n: d.months_since_donation })} /> : null}
                  </View>
                </View>
                <Button title={t("blood.contact")} size="sm" variant="secondary" loading={reveal.isPending && reveal.variables === d.donor_id} onPress={() => contact(d.donor_id!)} />
              </Card>
            ))
          )}
        </View>
      ) : (
        <View className="mt-4">
          {requests.isLoading ? <LoadingState /> : requests.error ? <ErrorState error={requests.error} onRetry={() => requests.refetch()} /> : !requests.data?.length ? (
            <EmptyState icon="water-outline" title={t("common.none")} />
          ) : (
            requests.data.map((r) => (
              <Card key={r.id} className="mb-2">
                <View className="flex-row items-center">
                  <View className="mr-3 h-12 w-12 items-center justify-center rounded-2xl bg-danger-600">
                    <Text weight="bold" tone="inverse">{r.blood_group}</Text>
                  </View>
                  <View className="flex-1">
                    <Text weight="semibold">{r.hospital_name}</Text>
                    <Text variant="caption" tone="muted">{r.district} · {t("blood.units")}: {num(r.units_needed, 0)} · {t("blood.neededBy")}: {date(r.needed_by)}</Text>
                  </View>
                </View>
                {r.patient_note ? <Text variant="caption" className="mt-2">{r.patient_note}</Text> : null}
                <View className="mt-3 flex-row gap-2">
                  <Button title={t("common.call")} icon="call-outline" size="sm" variant="secondary" className="flex-1" onPress={() => callNumber(r.contact_phone)} />
                  {r.requester_id === userId ? (
                    <Button title={t("blood.fulfilled")} size="sm" variant="outline" className="flex-1" onPress={() => updateReq.mutate({ id: r.id, status: "fulfilled" })} />
                  ) : (
                    <Button title={t("blood.report")} size="sm" variant="ghost" icon="flag-outline"
                      onPress={() => router.push({ pathname: "/(app)/feedback", params: { entity: "blood_request", id: r.id } })} />
                  )}
                </View>
              </Card>
            ))
          )}
        </View>
      )}
      <View className="mt-4 flex-row items-start">
        <Ionicons name="shield-checkmark-outline" size={16} color={colors.ink[400]} />
        <Text variant="caption" tone="muted" className="ml-1 flex-1">{t("blood.consent")}</Text>
      </View>
    </Screen>
  );
}
