import { router } from "expo-router";
import { useState } from "react";
import { useAcceptInvite } from "@/api/members";
import { Button, Input, Notice, Screen, Text } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { useAppStore } from "@/stores/app";

export default function AcceptInvite() {
  const { t } = useT();
  const [code, setCode] = useState("");
  const accept = useAcceptInvite();
  const setActive = useAppStore((s) => s.setActiveMember);

  const submit = async () => {
    const memberId = await accept.mutateAsync(code);
    setActive(memberId);
  };

  return (
    <Screen title={t("family.acceptInvite")}>
      <Text tone="muted" className="mb-4">{t("settings.joinCaregiver")}</Text>
      {accept.isSuccess ? (
        <>
          <Notice tone="success">{t("family.joined")}</Notice>
          <Button title={t("common.done")} className="mt-6" onPress={() => router.dismissTo("/(app)/(tabs)")} />
        </>
      ) : (
        <>
          {accept.error ? <Notice tone="danger">{t("errors.notFound")}</Notice> : null}
          <Input label={t("family.inviteCode")} value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={12} />
          <Button title={t("common.confirm")} size="lg" loading={accept.isPending} disabled={code.trim().length < 8} onPress={submit} />
        </>
      )}
    </Screen>
  );
}
