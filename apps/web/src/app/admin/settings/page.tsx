"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, ErrorState, ListSkeleton, PageHeader, useToast } from "@/components/ui";
import { api, errorText } from "@/lib/api";

const META: Record<string, { label: string; help: string }> = {
  registration_open: { label: "Allow new registrations", help: "Turn off to stop new sign-ups. Existing users are not affected." },
  scan_enabled: { label: "Prescription scanning", help: "Turn off to pause uploads and analysis (e.g. during engine maintenance)." },
  maintenance_mode: { label: "Maintenance mode flag", help: "Recorded for operations; shown to staff only. No user-facing behaviour yet." },
};

export default function SettingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["admin-settings"], queryFn: () => api<{ settings: Record<string, boolean> }>("admin/settings") });
  const set = useMutation({
    mutationFn: (v: { key: string; value: boolean }) => api("admin/settings", { method: "PUT", body: { [v.key]: v.value } }),
    onSuccess: () => { toast("Setting saved"); void qc.invalidateQueries({ queryKey: ["admin-settings"] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  return (
    <>
      <PageHeader title="System settings" subtitle="Platform-wide switches. Every change is recorded in the audit log." />
      {q.isLoading ? <ListSkeleton rows={3} /> : q.error || !q.data ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : (
        <ul className="max-w-2xl space-y-3">{Object.entries(q.data.settings).map(([k, on]) => (
          <li key={k}><Card className="flex items-center justify-between gap-4 p-4"><div><p className="font-medium">{META[k]?.label ?? k}</p><p className="text-sm text-ink-soft">{META[k]?.help}</p></div>
            <button role="switch" aria-checked={on} aria-label={META[k]?.label ?? k} disabled={set.isPending} onClick={() => set.mutate({ key: k, value: !on })} className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-teal-600" : "bg-[#cfd3cc]"}`}><span className={`absolute top-0.5 size-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></button></Card></li>
        ))}</ul>
      )}
    </>
  );
}
