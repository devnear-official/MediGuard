import { ageInYears } from "@medibox/shared";
import Constants from "expo-constants";
import { router } from "expo-router";
import { RefreshControl, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMembers } from "@/api/members";
import { useProfile } from "@/api/misc";
import { Avatar, Badge, Button, Card, Divider, ListRow, OfflineBanner, SectionTitle, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";
import { useAuth, useUserId } from "@/stores/auth";
import { colors } from "@/theme/tokens";

export default function Profile() {
  const { t } = useT();
  const profile = useProfile();
  const members = useMembers();
  const userId = useUserId();
  const signOut = useAuth((s) => s.signOut);
  const session = useAuth((s) => s.session);
  const setActive = useAppStore((s) => s.setActiveMember);

  return (
    <SafeAreaView edges={["top"]} className="flex-1 bg-surface">
      <OfflineBanner />
      <ScrollView contentContainerClassName="px-4 pb-10 pt-3"
        refreshControl={<RefreshControl refreshing={members.isRefetching} onRefresh={() => { members.refetch(); profile.refetch(); }} tintColor={colors.brand[700]} />}>
        <Card className="mt-2 flex-row items-center">
          <Avatar name={profile.data?.full_name || "?"} size={56} />
          <View className="ml-3 flex-1">
            <Text variant="heading" numberOfLines={1}>{profile.data?.full_name}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>{session?.user.email}</Text>
          </View>
          <Button title={t("common.edit")} size="sm" variant="outline" onPress={() => router.push("/(app)/settings")} />
        </Card>

        <SectionTitle title={t("family.title")} action={t("family.add")} onAction={() => router.push("/(app)/family/edit")} />
        <Card className="py-1">
          {(members.data ?? []).map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Divider /> : null}
              <ListRow
                title={m.full_name}
                subtitle={`${t(`relationships.${m.relationship}`)}${m.date_of_birth ? ` · ${t("family.years", { n: ageInYears(m.date_of_birth) })}` : ""}${m.blood_group ? ` · ${m.blood_group}` : ""}`}
                right={m.owner_id !== userId && m.linked_user_id !== userId ? <Badge label={t("family.caregiverFor")} tone="teal" /> : undefined}
                onPress={() => { setActive(m.id); router.push(`/(app)/family/${m.id}`); }}
              />
            </View>
          ))}
          <Divider />
          <ListRow icon="key-outline" iconTone="teal" title={t("family.acceptInvite")} onPress={() => router.push("/(app)/family/accept")} />
        </Card>

        <SectionTitle title={t("settings.title")} />
        <Card className="py-1">
          <ListRow icon="settings-outline" title={t("settings.title")} subtitle={`${t("settings.language")} · ${t("settings.notifications")}`} onPress={() => router.push("/(app)/settings")} />
          <Divider />
          <ListRow icon="notifications-outline" title={t("notifications.title")} onPress={() => router.push("/(app)/notifications")} />
          <Divider />
          <ListRow icon="help-buoy-outline" title={t("settings.support")} onPress={() => router.push("/(app)/feedback")} />
          <Divider />
          <ListRow icon="log-out-outline" iconTone="danger" title={t("auth.signOut")} danger onPress={signOut} />
        </Card>
        <Text variant="caption" tone="muted" className="mt-6 text-center">{`${t("app.name")} · ${t("settings.version")} ${Constants.expoConfig?.version ?? ""}`}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
