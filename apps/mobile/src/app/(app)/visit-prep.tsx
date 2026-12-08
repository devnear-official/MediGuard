import type { MedicalSummary } from "@medibox/shared";
import { useMutation } from "@tanstack/react-query";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { View } from "react-native";
import { useActiveMember } from "@/api/members";
import { MemberSwitcher } from "@/components/MemberSwitcher";
import { Badge, Button, Card, Disclaimer, IconButton, Input, ListRow, LoadingState, Notice, Screen, SectionTitle, Text } from "@/components/ui";
import { errorKey } from "@/lib/errors";
import { useT } from "@/lib/i18n";
import { invokeFunction } from "@/lib/supabase";

interface SummaryData {
  member: { name: string; date_of_birth: string | null; sex: string; blood_group: string | null };
  allergies: { allergen: string; severity: string; reaction: string | null }[];
  conditions: { name: string; kind: string; active: boolean }[];
  medications: { name: string; strength: string | null; dose: string; instructions: string | null }[];
  abnormal_results: { test: string; value: string; unit: string | null; flag: string; date: string | null }[];
  recent_visits: { doctor: string; specialty: string | null; date: string; reason: string | null }[];
}
interface SummaryResponse { data: SummaryData; ai: MedicalSummary | null; ai_error: string | null; generated_at: string }

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export default function VisitPrep() {
  const { t, lang, date } = useT();
  const { member } = useActiveMember();
  const [questions, setQuestions] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const gen = useMutation({
    mutationFn: () => invokeFunction<SummaryResponse>("medical-summary", { family_member_id: member!.id, use_ai: true }),
    onSuccess: (r) => {
      const aiQs = lang === "bn" ? r.ai?.questions_for_doctor_bn : r.ai?.questions_for_doctor_en;
      if (aiQs?.length && questions.length === 0) setQuestions(aiQs);
    },
  });
  const s = gen.data;

  const exportPdf = async () => {
    if (!s) return;
    const d = s.data;
    const list = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>` : `<p>—</p>`);
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"/><style>
      body{font-family:'Noto Sans Bengali','Hind Siliguri',sans-serif;color:#0F172A;padding:24px;font-size:12pt}
      h1{color:#0F3D8C;font-size:20pt;margin:0} h2{color:#0F3D8C;font-size:13pt;border-bottom:1px solid #E3E8EF;padding-bottom:4px;margin-top:18px}
      .muted{color:#5B6779;font-size:10pt} li{margin:3px 0} .ai{background:#F1F5FD;padding:10px;border-radius:8px}
    </style></head><body>
      <h1>${esc(d.member.name)}</h1>
      <p class="muted">${esc([d.member.sex, d.member.date_of_birth ? date(d.member.date_of_birth) : null, d.member.blood_group].filter(Boolean).join(" · "))}
        · ${esc(t("app.name"))} · ${esc(date(s.generated_at))}</p>
      ${s.ai ? `<h2>${esc(t("visitPrep.aiSummary"))}</h2><div class="ai">${esc(lang === "bn" ? s.ai.summary_bn : s.ai.summary_en).replace(/\n/g, "<br/>")}<p class="muted">${esc(t("common.aiGenerated"))}</p></div>` : ""}
      <h2>${esc(t("family.allergies"))}</h2>${list(d.allergies.map((a) => `${a.allergen} (${t(`severity.${a.severity}`)})${a.reaction ? ` — ${a.reaction}` : ""}`))}
      <h2>${esc(t("family.conditions"))}</h2>${list(d.conditions.map((c) => `${c.name}${c.active ? ` (${t("family.active")})` : ""}`))}
      <h2>${esc(t("visitPrep.currentMeds"))}</h2>${list(d.medications.map((m) => `${m.name} ${m.strength ?? ""} — ${m.dose}${m.instructions ? ` · ${m.instructions}` : ""}`))}
      <h2>${esc(t("visitPrep.recentResults"))}</h2>${list(d.abnormal_results.map((r) => `${r.test}: ${r.value} ${r.unit ?? ""} (${t(`labs.flag.${r.flag}`)})${r.date ? ` · ${date(r.date)}` : ""}`))}
      <h2>${esc(t("visitPrep.recentVisits"))}</h2>${list(d.recent_visits.map((v) => `${date(v.date)} — ${v.doctor}${v.specialty ? `, ${v.specialty}` : ""}${v.reason ? `: ${v.reason}` : ""}`))}
      <h2>${esc(t("visitPrep.myQuestions"))}</h2>${list(questions)}
      <p class="muted">${esc(t("common.notMedicalAdvice"))}</p>
    </body></html>`;
    const { uri } = await Print.printToFileAsync({ html });
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: t("visitPrep.exportPdf") });
  };

  return (
    <Screen title={t("visitPrep.title")}>
      <MemberSwitcher />
      <Button title={t("visitPrep.generate")} icon="sparkles-outline" className="mt-4" loading={gen.isPending} disabled={!member} onPress={() => gen.mutate()} />
      {gen.error ? <View className="mt-3"><Notice tone="danger">{t(errorKey(gen.error))}</Notice></View> : null}
      {gen.isPending ? <LoadingState /> : null}
      {s ? (
        <>
          {s.ai_error ? <View className="mt-3"><Notice tone="warning">{t("visitPrep.aiFailed")}</Notice></View> : null}
          {s.ai ? (
            <>
              <SectionTitle title={t("visitPrep.aiSummary")} />
              <Card><Badge label={t("common.aiGenerated")} tone="brand" icon="sparkles" /><Text className="mt-2">{lang === "bn" ? s.ai.summary_bn : s.ai.summary_en}</Text></Card>
            </>
          ) : null}
          <SectionTitle title={t("visitPrep.currentMeds")} />
          <Card className="py-1">
            {s.data.medications.length ? s.data.medications.map((m) => <ListRow key={m.name} icon="medical-outline" title={`${m.name} ${m.strength ?? ""}`} subtitle={m.dose} />)
              : <Text tone="muted" className="py-3">{t("common.none")}</Text>}
          </Card>
          <SectionTitle title={t("family.allergies")} />
          <Card className="py-1">
            {s.data.allergies.length ? s.data.allergies.map((a) => <ListRow key={a.allergen} icon="warning-outline" iconTone="danger" title={a.allergen} subtitle={t(`severity.${a.severity}`)} />)
              : <Text tone="muted" className="py-3">{t("family.noAllergies")}</Text>}
          </Card>
          {s.data.abnormal_results.length ? (
            <>
              <SectionTitle title={t("visitPrep.recentResults")} />
              <Card className="py-1">
                {s.data.abnormal_results.map((r, i) => <ListRow key={`${r.test}${i}`} icon="flask-outline" iconTone="warning" title={`${r.test}: ${r.value} ${r.unit ?? ""}`} subtitle={`${t(`labs.flag.${r.flag}`)}${r.date ? ` · ${date(r.date)}` : ""}`} />)}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      <SectionTitle title={t("visitPrep.myQuestions")} />
      <Card>
        {questions.map((q, i) => (
          <ListRow key={`${q}${i}`} title={q} right={<IconButton icon="close" label={t("common.delete")} onPress={() => setQuestions((l) => l.filter((_, j) => j !== i))} />} />
        ))}
        <View className="mt-2 flex-row items-end gap-2">
          <View className="flex-1"><Input value={draft} onChangeText={setDraft} placeholder={t("visitPrep.addQuestion")} /></View>
          <Button title={t("common.add")} className="mb-4" disabled={!draft.trim()} onPress={() => { setQuestions((l) => [...l, draft.trim()]); setDraft(""); }} />
        </View>
      </Card>
      {s ? <Button title={t("visitPrep.exportPdf")} icon="document-outline" size="lg" className="mt-4" onPress={exportPdf} /> : null}
      <Disclaimer />
    </Screen>
  );
}
