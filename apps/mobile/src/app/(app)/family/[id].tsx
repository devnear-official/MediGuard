import Ionicons from "@expo/vector-icons/Ionicons";
import { ageInYears, CAREGIVER_ACCESS_LEVELS, type CaregiverAccessLevel } from "@medibox/shared";
import * as Clipboard from "expo-clipboard";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Share, View } from "react-native";
import {
  useAccessLevel, useAllergies, useCaregivers, useConditions, useDeleteRow, useInviteCaregiver, useMember, useRevokeCaregiver,
} from "@/api/members";
import {
  Avatar, Badge, Button, Card, ChipGroup, Divider, ErrorState, IconButton, Input, ListRow, LoadingState, Notice, Screen, SectionTitle, Text,
} from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { colors } from "@/theme/tokens";

const SEVERITY_TONE = { mild: "neutral", moderate: "warning", severe: "danger", life_threatening: "danger" } as const;

export default function MemberDetail() {
  const { t, date } = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const member = useMember(id);
  const access = useAccessLevel(id);
  const allergies = useAllergies(id);
  const conditions = useConditions(id);
  const caregivers = useCaregivers(id);
  const delAllergy = useDeleteRow("allergies", "allergies");
  const delCondition = useDeleteRow("medical_conditions", "conditions");
  const invite = useInviteCaregiver();
  const revoke = useRevokeCaregiver();
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState<CaregiverAccessLevel>("viewer");
  const [code, setCode] = useState<string | null>(null);
  const [showInvite, setShowInvite] = useState(false);

  if (member.isLoading) return <LoadingState />;
  if (member.error || !member.data) return <ErrorState error={member.error} onRetry={() => member.refetch()} />;
  const m = member.data;
  const lvl = access.data ?? 0;
  const canEdit = lvl >= 2;
  const isOwner = lvl >= 4;

  const confirmDelete = (onYes: () => void) =>
    Alert.alert(t("common.delete"), undefined, [{ text: t("common.cancel"), style: "cancel" }, { text: t("common.delete"), style: "destructive", onPress: onYes }]);

  const sendInvite = async () => {
    const c = await invite.mutateAsync({ memberId: m.id, email, level });
    setCode(c);
    setEmail("");
  };

  return (
    <Screen
      title={m.full_name}
      headerRight={isOwner ? () => <IconButton icon="create-outline" label={t("common.edit")} tone="brand" onPress={() => router.push({ pathname: "/(app)/family/edit", params: { id: m.id } })} /> : undefined}
    >
      <Card className="flex-row items-center">
        <Avatar name={m.full_name} size={60} />
        <View className="ml-3 flex-1">
          <Text variant="heading">{m.full_name}</Text>
          <Text tone="muted">
            {t(`relationships.${m.relationship}`)}
            {m.date_of_birth ? ` · ${t("family.years", { n: ageInYears(m.date_of_birth) })}` : ""}
            {m.sex !== "unspecified" ? ` · ${t(`sexes.${m.sex}`)}` : ""}
          </Text>
        </View>
        {m.blood_group ? (
          <View className="items-center rounded-xl bg-danger-50 px-3 py-1.5">
            <Ionicons name="water" size={14} color={colors.danger[600]} />
            <Text weight="bold" tone="danger">{m.blood_group}</Text>
          </View>
        ) : null}
      </Card>

      <SectionTitle title={t("family.allergies")} action={canEdit ? t("common.add") : undefined}
        onAction={() => router.push({ pathname: "/(app)/family/allergy", params: { member: m.id } })} />
      <Card className="py-1">
        {allergies.data?.length ? allergies.data.map((a, i) => (
          <View key={a.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow icon="warning-outline" iconTone={a.severity === "mild" ? "warning" : "danger"} title={a.allergen}
              subtitle={`${t(`allergenTypes.${a.allergen_type}`)}${a.reaction ? ` · ${a.reaction}` : ""}`}
              right={
                <View className="flex-row items-center">
                  <Badge label={t(`severity.${a.severity}`)} tone={SEVERITY_TONE[a.severity]} />
                  {lvl >= 3 ? <IconButton icon="trash-outline" label={t("common.delete")} onPress={() => confirmDelete(() => delAllergy.mutate(a.id))} /> : null}
                </View>
              } />
          </View>
        )) : <Text tone="muted" className="py-3">{t("family.noAllergies")}</Text>}
      </Card>

      <SectionTitle title={t("family.conditions")} action={canEdit ? t("common.add") : undefined}
        onAction={() => router.push({ pathname: "/(app)/family/condition", params: { member: m.id } })} />
      <Card className="py-1">
        {conditions.data?.length ? conditions.data.map((c, i) => (
          <View key={c.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow icon={c.kind === "surgery" ? "cut-outline" : "fitness-outline"} iconTone="teal" title={c.name}
              subtitle={`${t(`conditionKinds.${c.kind}`)}${c.diagnosed_date ? ` · ${date(c.diagnosed_date)}` : ""}`}
              right={
                <View className="flex-row items-center">
                  {c.is_active ? <Badge label={t("family.active")} tone="brand" /> : null}
                  {lvl >= 3 ? <IconButton icon="trash-outline" label={t("common.delete")} onPress={() => confirmDelete(() => delCondition.mutate(c.id))} /> : null}
                </View>
              } />
          </View>
        )) : <Text tone="muted" className="py-3">{t("family.noConditions")}</Text>}
      </Card>

      <SectionTitle title={t("records.visits")} action={canEdit ? t("records.addVisit") : undefined}
        onAction={() => router.push({ pathname: "/(app)/family/visit", params: { member: m.id } })} />

      {isOwner ? (
        <>
          <SectionTitle title={t("family.caregivers")} action={showInvite ? undefined : t("family.inviteCaregiver")} onAction={() => setShowInvite(true)} />
          <Card className="py-1">
            {caregivers.data?.length ? caregivers.data.map((c, i) => (
              <View key={c.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow icon="person-outline" title={c.invite_email} subtitle={t(`access.${c.access_level}`)}
                  right={
                    <View className="flex-row items-center">
                      {c.status === "pending" ? <Badge label={t("family.pending")} tone="warning" /> : null}
                      <IconButton icon="close-circle-outline" label={t("family.revoke")} onPress={() => confirmDelete(() => revoke.mutate(c.id))} />
                    </View>
                  } />
              </View>
            )) : !showInvite ? <Text tone="muted" className="py-3">{t("common.none")}</Text> : null}
            {showInvite ? (
              <View className="py-3">
                {code ? (
                  <View>
                    <Notice tone="success">{t("family.inviteCreated")}</Notice>
                    <Text variant="display" className="my-3 text-center tracking-widest" selectable>{code}</Text>
                    <View className="flex-row gap-2">
                      <Button title={t("common.copy")} variant="outline" icon="copy-outline" className="flex-1" onPress={() => Clipboard.setStringAsync(code)} />
                      <Button title={t("common.share")} variant="secondary" icon="share-social-outline" className="flex-1"
                        onPress={() => Share.share({ message: `MediBox ${t("family.inviteCode")}: ${code}` })} />
                    </View>
                  </View>
                ) : (
                  <View>
                    {invite.error ? <Notice tone="danger">{t(errorKey(invite.error))}</Notice> : null}
                    <Input label={t("family.inviteEmail")} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
                    <ChipGroup label={t("family.accessLevel")} value={level} onChange={(v) => setLevel(v as CaregiverAccessLevel)}
                      options={CAREGIVER_ACCESS_LEVELS.map((l) => ({ value: l, label: t(`access.${l}`) }))} />
                    <Button title={t("family.inviteCaregiver")} loading={invite.isPending} disabled={!email.includes("@")} onPress={sendInvite} />
                  </View>
                )}
              </View>
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
