import Ionicons from "@expo/vector-icons/Ionicons";
import { ageInYears } from "@medibox/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useActiveMember } from "@/api/members";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";
import { useUserId } from "@/stores/auth";
import { colors } from "@/theme/tokens";
import { Avatar, Badge, Button, Text } from "./ui";

/** Compact "Viewing: <member> ▾" control used on main screens; opens a bottom sheet to switch. */
export function MemberSwitcher() {
  const { t } = useT();
  const { member, members } = useActiveMember();
  const setActive = useAppStore((s) => s.setActiveMember);
  const userId = useUserId();
  const [open, setOpen] = useState(false);
  if (!member) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t("home.viewing")}: ${member.full_name}. ${t("family.switchMember")}`}
        onPress={() => setOpen(true)}
        className="min-h-[48px] flex-row items-center self-start rounded-full border border-line bg-card py-1 pl-1 pr-3 active:bg-surface"
      >
        <Avatar name={member.full_name} size={36} />
        <View className="ml-2">
          <Text variant="caption" tone="muted">{t("home.viewing")}</Text>
          <Text variant="label" weight="semibold" numberOfLines={1}>{member.relationship === "self" && member.owner_id === userId ? t("family.me") : member.full_name}</Text>
        </View>
        <Ionicons name="chevron-down" size={16} color={colors.ink[500]} style={{ marginLeft: 6 }} />
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable className="flex-1 bg-black/40" onPress={() => setOpen(false)} accessibilityLabel={t("common.close")} />
        <View className="rounded-t-3xl bg-card px-4 pb-8 pt-3">
          <View className="mb-3 h-1.5 w-10 self-center rounded-full bg-line" />
          <Text variant="heading" className="mb-2">{t("family.switchMember")}</Text>
          <ScrollView style={{ maxHeight: 420 }}>
            {members.map((m) => {
              const shared = m.owner_id !== userId && m.linked_user_id !== userId;
              const selected = m.id === member.id;
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => { setActive(m.id); setOpen(false); }}
                  className={`mb-2 min-h-[64px] flex-row items-center rounded-2xl px-3 ${selected ? "bg-brand-50" : "active:bg-surface"}`}
                >
                  <Avatar name={m.full_name} />
                  <View className="ml-3 flex-1">
                    <Text weight="semibold">{m.full_name}</Text>
                    <Text variant="caption" tone="muted">
                      {t(`relationships.${m.relationship}`)}
                      {m.date_of_birth ? ` · ${t("family.years", { n: ageInYears(m.date_of_birth) })}` : ""}
                      {m.blood_group ? ` · ${m.blood_group}` : ""}
                    </Text>
                  </View>
                  {shared ? <Badge label={t("family.caregiverFor")} tone="teal" /> : null}
                  {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.brand[700]} style={{ marginLeft: 8 }} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <Button title={t("family.add")} variant="secondary" icon="person-add-outline" className="mt-2"
            onPress={() => { setOpen(false); router.push("/(app)/family/edit"); }} />
        </View>
      </Modal>
    </>
  );
}
