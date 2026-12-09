"use client";

import { Check, Pill, SkipForward } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Badge, Card, EmptyState, ErrorState, ListSkeleton, useToast, type Tone } from "./ui";
import { api, errorText } from "@/lib/api";
import { useMemberQuery, useMembers } from "@/lib/hooks";

interface Dose {
  medicationId: string; name: string; strength: string | null; doseAmount: number; doseUnit: string;
  scheduledFor: string; localTime: string; status: "pending" | "overdue" | "taken" | "skipped" | "missed"; logged: boolean;
}
const TONE: Record<Dose["status"], Tone> = { pending: "neutral", overdue: "warn", taken: "ok", skipped: "neutral", missed: "danger" };
const LABEL: Record<Dose["status"], string> = { pending: "Upcoming", overdue: "Due", taken: "Taken", skipped: "Skipped", missed: "Missed" };

export const localToday = () => {
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

export function DoseList({ date = localToday(), compact }: { date?: string; compact?: boolean }) {
  const { current, canEdit } = useMembers();
  const toast = useToast();
  const qc = useQueryClient();
  const q = useMemberQuery<{ doses: Dose[] }>("doses", { from: date, to: date });
  const log = useMutation({
    mutationFn: (v: { d: Dose; status: "taken" | "skipped" | "missed" }) =>
      api(`members/${current!.id}/medications/${v.d.medicationId}/logs`, { method: "POST", body: { scheduledFor: v.d.scheduledFor, status: v.status } }),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["m", current?.id] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });

  if (q.isLoading) return <ListSkeleton rows={3} />;
  if (q.error) return <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} />;
  const doses = q.data?.doses ?? [];
  if (!doses.length) return <EmptyState icon={<Pill className="size-6" />} title="No doses scheduled today" body="Add a medicine with a schedule and its doses will appear here." />;

  return (
    <ul className="space-y-2.5">
      {doses.map((d) => (
        <li key={`${d.medicationId}-${d.scheduledFor}`}>
          <Card className="flex flex-wrap items-center justify-between gap-3 p-3.5">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-xl bg-teal-50 text-teal-700"><Pill className="size-5" aria-hidden /></div>
              <div>
                <p className="font-medium">{d.name}{d.strength ? <span className="font-normal text-muted"> {d.strength}</span> : null}</p>
                <p className="text-xs text-muted">{d.localTime} · {d.doseAmount} {d.doseUnit}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={TONE[d.status]}>{LABEL[d.status]}</Badge>
              {canEdit && d.status !== "taken" && (
                <>
                  <button disabled={log.isPending} onClick={() => log.mutate({ d, status: "taken" })} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-teal-600 px-3 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-60"><Check className="size-3.5" aria-hidden />Taken</button>
                  {!compact && d.status !== "skipped" && <button disabled={log.isPending} onClick={() => log.mutate({ d, status: "skipped" })} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line px-3 text-xs font-medium text-ink-soft hover:bg-teal-50 disabled:opacity-60"><SkipForward className="size-3.5" aria-hidden />Skip</button>}
                </>
              )}
              {canEdit && d.status === "taken" && <button disabled={log.isPending} onClick={() => log.mutate({ d, status: "skipped" })} className="text-xs text-muted underline">Undo</button>}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}
