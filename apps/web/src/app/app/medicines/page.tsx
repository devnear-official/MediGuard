"use client";

import { useSearchParams } from "next/navigation";
import { AlertTriangle, Pencil, Pill, Plus, Trash2 } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { FormFields, readForm, type FieldDef } from "@/components/crud";
import { DoseList } from "@/components/doses";
import { emptySchedule, fromApi, ScheduleEditor, scheduleError, toApi, type ScheduleDraft } from "@/components/schedule-editor";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, fmtDate, ListSkeleton, Modal, Notice, PageHeader, Tabs } from "@/components/ui";
import { ApiError, errorText } from "@/lib/api";
import { useMemberMutation, useMemberQuery, useMembers } from "@/lib/hooks";

const FIELDS: FieldDef[] = [
  { name: "name", label: "Medicine name", required: true, placeholder: "e.g. Napa", half: true },
  { name: "strength", label: "Strength", placeholder: "e.g. 500mg", half: true },
  { name: "dosageForm", label: "Form", placeholder: "tablet, syrup, injection…", half: true },
  { name: "genericName", label: "Generic name", half: true },
  { name: "doseAmount", label: "Amount per dose", type: "number", min: 0.01, half: true },
  { name: "doseUnit", label: "Unit", half: true, placeholder: "tablet, ml, drops…" },
  { name: "instructions", label: "Instructions", hint: "e.g. after meals, with water", type: "textarea" },
  { name: "startDate", label: "Start date", type: "date", half: true },
  { name: "endDate", label: "End date", type: "date", half: true, hint: "Leave empty for ongoing" },
  { name: "stockQuantity", label: "Stock on hand", type: "number", min: 0, half: true, hint: "We’ll warn you before it runs out" },
  { name: "refillThresholdDays", label: "Warn me when days left ≤", type: "number", min: 0, max: 90, half: true },
  { name: "expiryDate", label: "Expiry date", type: "date", half: true },
  { name: "status", label: "Status", type: "select", half: true, options: [{ value: "active", label: "Active" }, { value: "paused", label: "Paused" }, { value: "completed", label: "Completed" }, { value: "discontinued", label: "Discontinued" }] },
];
const STATUS_TONE = { active: "ok", paused: "warn", completed: "neutral", discontinued: "neutral" } as const;

function describe(s: any) {
  const t = (s.times ?? []).join(", ");
  switch (s.frequency) {
    case "daily": return `Every day at ${t}`;
    case "specific_days": return `${(s.daysOfWeek ?? []).map((d: number) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ")} at ${t}`;
    case "interval": return `Every ${s.intervalDays} days at ${t}`;
    default: return "Only when needed";
  }
}

function MedicinesInner() {
  const { canEdit, canDelete, current } = useMembers();
  const params = useSearchParams();
  const [tab, setTab] = useState<"today" | "all">("today");
  const list = useMemberQuery<{ items: any[] }>("medications");
  const adh = useMemberQuery<{ days: number; adherencePercent: number | null; taken: number; skipped: number; missed: number; total: number }>("adherence", { days: 30 });
  const create = useMemberMutation("medications", { success: "Medicine added" });
  const patch = useMemberMutation("medications", { method: "PATCH", success: "Medicine updated" });
  const del = useMemberMutation("medications", { method: "DELETE", success: "Medicine deleted" });
  const [editing, setEditing] = useState<any | "new" | null>(null);
  const [toDelete, setToDelete] = useState<any>(null);
  const [schedules, setSchedules] = useState<ScheduleDraft[]>([]);
  const [localErr, setLocalErr] = useState("");

  useEffect(() => { if (params.get("new") && canEdit) openNew(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [params, canEdit]);
  const openNew = () => { setSchedules([emptySchedule()]); setLocalErr(""); setEditing("new"); setTab("all"); };
  const openEdit = (m: any) => { setSchedules((m.schedules ?? []).map(fromApi)); setLocalErr(""); setEditing(m); };
  const close = () => { setEditing(null); create.reset(); patch.reset(); };
  const mut = editing === "new" ? create : patch;

  function submit(form: HTMLFormElement) {
    const bad = schedules.map(scheduleError).find(Boolean);
    if (bad) return setLocalErr(bad);
    setLocalErr("");
    const body = { ...readForm(form, FIELDS, editing !== "new"), schedules: schedules.map(toApi) };
    if (editing === "new") create.mutate({ body }, { onSuccess: close });
    else patch.mutate({ id: editing.id, body }, { onSuccess: close });
  }
  const initial = editing === "new" ? { doseAmount: 1, doseUnit: "tablet", status: "active", refillThresholdDays: 5 } : editing ?? undefined;

  return (
    <>
      <PageHeader title="Medicines" subtitle={current ? `Schedule, doses and stock for ${current.fullName}.` : undefined}
        actions={canEdit ? <Button onClick={openNew}><Plus className="size-4" aria-hidden />Add medicine</Button> : undefined} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "today", label: "Today" }, { id: "all", label: "All medicines" }]} />

      {tab === "today" && (
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <DoseList />
          <Card className="h-fit p-5">
            <h2 className="font-semibold">Last 30 days</h2>
            {adh.isLoading ? <ListSkeleton rows={1} /> : adh.data?.total ? (
              <>
                <p className="mt-2 font-display text-5xl font-semibold text-teal-700">{adh.data.adherencePercent}%</p>
                <p className="text-sm text-ink-soft">of logged doses taken</p>
                <p className="mt-3 flex flex-wrap gap-2 text-xs"><Badge tone="ok">{adh.data.taken} taken</Badge><Badge>{adh.data.skipped} skipped</Badge><Badge tone="danger">{adh.data.missed} missed</Badge></p>
              </>
            ) : <p className="mt-2 text-sm text-ink-soft">Mark doses as taken and your progress will show here.</p>}
          </Card>
        </div>
      )}

      {tab === "all" && (list.isLoading ? <ListSkeleton /> : list.error ? <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} /> : !list.data?.items.length ? (
        <EmptyState icon={<Pill className="size-6" />} title="No medicines yet" body="Add a medicine with a schedule to see daily doses, track stock and get refill warnings." action={canEdit ? <Button onClick={openNew}><Plus className="size-4" />Add medicine</Button> : undefined} />
      ) : (
        <ul className="space-y-3">{list.data.items.map((m) => (
          <li key={m.id}><Card className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><p className="font-medium">{m.name}{m.strength ? <span className="font-normal text-muted"> {m.strength}</span> : null}</p><Badge tone={STATUS_TONE[m.status as keyof typeof STATUS_TONE]}>{m.status}</Badge></div>
                <p className="mt-0.5 text-sm text-ink-soft">{m.doseAmount} {m.doseUnit}{m.instructions ? ` · ${m.instructions}` : ""}</p>
                {m.schedules?.map((s: any) => <p key={s.id} className="mt-0.5 text-xs text-muted">{describe(s)}</p>)}
                {m.stockQuantity != null && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs">
                    {m.refill?.needsRefill && <AlertTriangle className="size-3.5 text-warn" aria-hidden />}
                    <span className={m.refill?.needsRefill ? "font-medium text-warn" : "text-ink-soft"}>Stock: {m.stockQuantity}{m.refill?.daysRemaining != null ? ` · about ${m.refill.daysRemaining} day${m.refill.daysRemaining === 1 ? "" : "s"} left` : ""}</span>
                  </p>
                )}
                {m.expiryDate && <p className="text-xs text-muted">Expires {fmtDate(m.expiryDate)}</p>}
              </div>
              <div className="flex shrink-0 gap-1">
                {canEdit && <button aria-label={`Edit ${m.name}`} onClick={() => openEdit(m)} className="grid size-10 place-items-center rounded-lg text-ink-soft hover:bg-teal-50"><Pencil className="size-4" /></button>}
                {canDelete && <button aria-label={`Delete ${m.name}`} onClick={() => setToDelete(m)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
              </div>
            </div>
          </Card></li>
        ))}</ul>
      ))}

      <p className="mt-8 text-xs text-muted">MediBox does not prescribe or change doses. Follow your doctor’s instructions, and ask a pharmacist or doctor before changing how you take any medicine. Reminder notifications are not available yet — doses appear here and on your home screen.</p>

      <Modal open={editing !== null} onClose={close} title={editing === "new" ? "Add medicine" : "Edit medicine"} wide>
        <form noValidate onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }} className="space-y-5">
          {(localErr || mut.error) && <Notice tone="danger">{localErr || errorText(mut.error)}</Notice>}
          <FormFields fields={FIELDS} initial={initial} errors={mut.error instanceof ApiError ? mut.error.details : undefined} />
          <ScheduleEditor value={schedules} onChange={setSchedules} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={close}>Cancel</Button><Button type="submit" loading={mut.isPending}>Save medicine</Button></div>
        </form>
      </Modal>
      <ConfirmDialog open={!!toDelete} title={`Delete ${toDelete?.name ?? "medicine"}?`} body="Its schedule and dose history will be removed. To stop it without losing history, set the status to Completed or Discontinued instead." busy={del.isPending}
        onClose={() => setToDelete(null)} onConfirm={() => del.mutate({ id: toDelete.id }, { onSuccess: () => setToDelete(null) })} />
    </>
  );
}
export default function Medicines() {
  return <Suspense><MedicinesInner /></Suspense>;
}
