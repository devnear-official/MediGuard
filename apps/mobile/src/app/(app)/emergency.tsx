import { emergencyContactSchema, type TablesUpdate } from "@medibox/shared";
import { useQueryClient } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { Alert, Share, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { useAccessLevel, useActiveMember } from "@/api/members";
import { useEmergencyAccessLog, useEmergencyProfile } from "@/api/misc";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Button, Card, Divider, IconButton, Input, ListRow, LoadingState, Notice, Screen, SectionTitle, Text, ToggleRow } from "@/components/ui";
import { unwrap } from "@/lib/db";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/tokens";

type Contact = { name: string; relationship?: string; phone: string };
const tokenKey = (memberId: string) => `medibox-ec-${memberId}`;
const webUrl = (Constants.expoConfig?.extra?.publicWebUrl as string | undefined) ?? "";

/**
 * The QR encodes {web}/e/{token}. Only a hash of the token is stored on the server, so the token is
 * kept in this phone's secure storage; on a new phone the user simply generates a new QR.
 */
export default function Emergency() {
  const { t, date, time } = useT();
  const qc = useQueryClient();
  const { member } = useActiveMember();
  const access = useAccessLevel(member?.id);
  const profile = useEmergencyProfile(member?.id);
  const log = useEmergencyAccessLog(profile.data?.id);
  const [token, setToken] = useState<string | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [notes, setNotes] = useState("");
  const [draft, setDraft] = useState<Contact>({ name: "", phone: "" });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const isOwner = (access.data ?? 0) >= 4;

  useEffect(() => {
    if (!member) return;
    SecureStore.getItemAsync(tokenKey(member.id)).then(setToken);
  }, [member]);
  useEffect(() => {
    setContacts((profile.data?.emergency_contacts as Contact[] | undefined) ?? []);
    setNotes(profile.data?.additional_notes ?? "");
  }, [profile.data]);

  if (!member || profile.isLoading) return <LoadingState />;
  const p = profile.data;

  const save = async (patch: Omit<TablesUpdate<"emergency_profiles">, "token_hash" | "id">) => {
    setSaving(true);
    setError(null);
    try {
      if (p) unwrap(await supabase.from("emergency_profiles").update(patch).eq("id", p.id));
      else unwrap(await supabase.from("emergency_profiles").insert({ family_member_id: member.id, ...patch }));
      await qc.invalidateQueries({ queryKey: ["emergency", member.id] });
    } catch (e) {
      setError(t(errorKey(e)));
    } finally {
      setSaving(false);
    }
  };

  const generate = async () => {
    const tk = unwrap(await supabase.rpc("rotate_emergency_token", { p_member: member.id })) as string;
    await SecureStore.setItemAsync(tokenKey(member.id), tk);
    setToken(tk);
    await save({ is_enabled: true });
  };

  const addContact = () => {
    const r = emergencyContactSchema.safeParse(draft);
    if (!r.success) return setError(t(r.error.issues[0]?.message ?? "validation.required"));
    const next = [...contacts, { name: r.data.name, relationship: r.data.relationship, phone: r.data.phone }];
    setContacts(next);
    setDraft({ name: "", phone: "" });
    save({ emergency_contacts: next });
  };

  const url = token ? `${webUrl}/e/${token}` : null;

  return (
    <Screen title={t("emergency.title")}>
      <MemberSwitcher />
      <Text tone="muted" className="mt-3">{t("emergency.intro")}</Text>
      {error ? <View className="mt-3"><Notice tone="danger">{error}</Notice></View> : null}

      <Card className="mt-4 items-center">
        {p?.is_enabled && url ? (
          <>
            <View className="rounded-2xl bg-white p-3" accessibilityLabel={t("emergency.title")}>
              <QRCode value={url} size={210} color={colors.ink[900]} ecl="M" />
            </View>
            <Text weight="bold" className="mt-3">{member.full_name}{member.blood_group ? ` · ${member.blood_group}` : ""}</Text>
            <Text variant="caption" tone="muted" className="mt-1 text-center">{t("emergency.lockScreenTip")}</Text>
            <Button title={t("common.share")} icon="share-social-outline" variant="secondary" size="sm" className="mt-3" onPress={() => Share.share({ message: url })} />
          </>
        ) : p?.is_enabled && !url ? (
          <Text tone="muted" className="text-center">{t("emergency.rotate")}</Text>
        ) : (
          <Text tone="muted" className="text-center">{t("emergency.disabled")}</Text>
        )}
        {isOwner ? (
          <Button title={p?.token_hash ? t("emergency.rotate") : t("emergency.generate")} icon="qr-code-outline" variant={p?.token_hash ? "outline" : "primary"}
            className="mt-4 self-stretch" loading={saving}
            onPress={() => (p?.token_hash ? Alert.alert(t("emergency.rotate"), undefined, [{ text: t("common.cancel"), style: "cancel" }, { text: t("common.confirm"), onPress: generate }]) : generate())} />
        ) : null}
      </Card>

      {isOwner && p ? (
        <>
          <SectionTitle title={t("emergency.show")} />
          <Card className="py-1">
            <ToggleRow label={t("emergency.enable")} value={p.is_enabled} onChange={(v) => save({ is_enabled: v })} />
            <Divider />
            <ToggleRow label={t("family.bloodGroup")} value={p.show_blood_group} onChange={(v) => save({ show_blood_group: v })} />
            <ToggleRow label={t("family.allergies")} value={p.show_allergies} onChange={(v) => save({ show_allergies: v })} />
            <ToggleRow label={t("family.conditions")} value={p.show_conditions} onChange={(v) => save({ show_conditions: v })} />
            <ToggleRow label={t("medicines.title")} value={p.show_medications} onChange={(v) => save({ show_medications: v })} />
          </Card>

          <SectionTitle title={t("emergency.contacts")} />
          <Card>
            {contacts.map((c, i) => (
              <ListRow key={`${c.phone}${i}`} icon="call-outline" title={c.name} subtitle={c.phone}
                right={<IconButton icon="trash-outline" label={t("common.delete")} onPress={() => { const next = contacts.filter((_, j) => j !== i); setContacts(next); save({ emergency_contacts: next }); }} />} />
            ))}
            {contacts.length < 5 ? (
              <View className="mt-2">
                <Input label={t("emergency.contactName")} value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} />
                <Input label={t("blood.phone")} value={draft.phone} onChangeText={(v) => setDraft({ ...draft, phone: v })} keyboardType="phone-pad" />
                <Button title={t("emergency.addContact")} icon="add" variant="secondary" onPress={addContact} />
              </View>
            ) : null}
          </Card>

          <SectionTitle title={t("emergency.notes")} />
          <Input value={notes} onChangeText={setNotes} multiline maxLength={500} />
          <Button title={t("common.save")} variant="outline" loading={saving} onPress={() => save({ additional_notes: notes || null })} />

          <SectionTitle title={t("emergency.accessLog")} />
          <Card className="py-1">
            {log.data?.length ? log.data.map((l) => (
              <ListRow key={l.id} icon="eye-outline" title={`${date(l.accessed_at)} · ${time(new Date(l.accessed_at).toTimeString().slice(0, 5))}`} />
            )) : <Text tone="muted" className="py-3">{t("emergency.noViews")}</Text>}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
