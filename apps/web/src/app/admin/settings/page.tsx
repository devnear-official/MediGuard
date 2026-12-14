"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, ErrorState, Input, ListSkeleton, PageHeader, Select, useToast } from "@/components/ui";
import { api, errorText } from "@/lib/api";

const META: Record<string, { label: string; help: string }> = {
  registration_open: { label: "Allow new registrations", help: "Turn off to stop new sign-ups. Existing users are not affected." },
  scan_enabled: { label: "Prescription scanning", help: "Turn off to pause uploads and analysis (e.g. during engine maintenance)." },
  maintenance_mode: { label: "Maintenance mode flag", help: "Recorded for operations; shown to staff only. No user-facing behaviour yet." },
  gemini_enabled: { label: "Allow the AI second reader (Claude / Gemini)", help: "Master switch. Even when on, an image is only sent for users who gave consent, and only in the mode below. The API key lives on the engine server, never here." },
};
const MODES = [
  { value: "native", label: "Native only: never use AI" },
  { value: "smart", label: "Smart: use AI only when the first reading is doubtful" },
  { value: "full", label: "AI reads every scan (recommended); built-in reader only if AI fails" },
];

export default function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<{ settings: Record<string, boolean | string | number> }>("admin/settings") });
  const set = useMutation({
    mutationFn: (v: { key: string; value: boolean | string | number }) => api("admin/settings", { method: "PUT", body: { [v.key]: v.value } }),
    onSuccess: () => { toast("Setting saved"); void qc.invalidateQueries({ queryKey: ["admin-settings"] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  return (
    <>
      <PageHeader title="System settings" subtitle="Platform-wide switches. Every change is recorded in the audit log." />
      {q.isLoading ? <ListSkeleton rows={3} /> : q.error || !q.data ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : (
        <ul className="max-w-2xl space-y-3">
          <li><Card className="space-y-3 p-4"><div><p className="font-medium">Reading mode (when AI is allowed)</p><p className="text-sm text-ink-soft">Applies only if the AI switch is on. Native OCR always runs first and keeps working if Gemini is down.</p></div>
            <Select label="" aria-label="OCR mode" value={String(q.data.settings.ocr_mode)} disabled={set.isPending} onChange={(e) => set.mutate({ key: "ocr_mode", value: e.target.value })} options={MODES} /></Card></li>
          <li><Card className="space-y-3 p-4"><div><p className="font-medium">Daily AI limit</p><p className="text-sm text-ink-soft">Maximum scans per day that may use AI. 0 means none. Over the limit, scans are read natively.</p></div>
            <Input label="" aria-label="Daily AI limit" type="number" min={0} max={100000} defaultValue={Number(q.data.settings.gemini_daily_limit)} disabled={set.isPending} onBlur={(e) => { const n = Number(e.target.value); if (Number.isInteger(n) && n >= 0 && n !== q.data!.settings.gemini_daily_limit) set.mutate({ key: "gemini_daily_limit", value: n }); }} /></Card></li>
          {Object.entries(q.data.settings).filter(([, on]) => typeof on === "boolean").map(([k, on]) => (
          <li key={k}><Card className="flex items-center justify-between gap-4 p-4"><div><p className="font-medium">{META[k]?.label ?? k}</p><p className="text-sm text-ink-soft">{META[k]?.help}</p></div>
            <button role="switch" aria-checked={on as boolean} aria-label={META[k]?.label ?? k} disabled={set.isPending} onClick={() => set.mutate({ key: k, value: !on })} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-teal-600" : "bg-[#cfd3cc]"}`}><span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></button></Card></li>
        ))}</ul>
      )}
    </>
  );
}
