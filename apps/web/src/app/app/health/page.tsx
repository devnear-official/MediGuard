"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { bmi as calcBmi } from "@medibox/shared/calculators";
import { LineChart } from "@/components/charts";
import { FormModal, type FieldDef } from "@/components/crud";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, fmtDate, ListSkeleton, Notice, PageHeader, Tabs } from "@/components/ui";
import { ApiError, errorText } from "@/lib/api";
import { useMemberMutation, useMemberQuery, useMembers } from "@/lib/hooks";

const METRICS = {
  weight: { label: "Weight", unit: "kg", icon: "kg" },
  blood_pressure: { label: "Blood pressure", unit: "mmHg" },
  blood_glucose: { label: "Blood sugar", unit: "mmol/L" },
  heart_rate: { label: "Heart rate", unit: "bpm" },
  spo2: { label: "Oxygen (SpO₂)", unit: "%" },
  temperature: { label: "Temperature", unit: "°F" },
  height: { label: "Height", unit: "cm" },
} as const;
type MetricKey = keyof typeof METRICS;
const UNIT_CODE: Record<MetricKey, string> = { weight: "kg", blood_pressure: "mmHg", blood_glucose: "mmol/L", heart_rate: "bpm", spo2: "%", temperature: "F", height: "cm" };
const nowLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export default function Health() {
  const { current, canEdit, canDelete } = useMembers();
  const [type, setType] = useState<MetricKey>("weight");
  const m = METRICS[type];
  const q = useMemberQuery<{ items: any[]; total: number }>("metrics", { metricType: type, limit: 100 });
  const create = useMemberMutation("metrics", { success: "Reading saved" });
  const del = useMemberMutation("metrics", { method: "DELETE", success: "Reading deleted" });
  const [open, setOpen] = useState(false);
  const [toDelete, setToDelete] = useState<any>(null);

  const fields: FieldDef[] = [
    { name: "value", label: type === "blood_pressure" ? "Systolic (top number)" : `${m.label} (${m.unit})`, type: "number", required: true, half: true },
    ...(type === "blood_pressure" ? [{ name: "value2", label: "Diastolic (bottom number)", type: "number" as const, required: true, half: true }] : []),
    ...(type === "blood_glucose" ? [{ name: "context", label: "When", type: "select" as const, half: true, options: [{ value: "fasting", label: "Fasting" }, { value: "after_meal", label: "After a meal" }, { value: "random", label: "Random" }] }] : []),
    { name: "measuredAt", label: "Date & time", type: "datetime", required: true, half: true },
    { name: "note", label: "Note", type: "textarea" },
  ];

  const items = q.data?.items ?? [];
  const points = [...items].reverse().map((r) => ({ x: +new Date(r.measuredAt), y: r.value, y2: r.value2 }));
  const latest = items[0];
  const weight = useMemberQuery<{ items: any[] }>("metrics", { metricType: "weight", limit: 1 }, type !== "weight");
  const latestWeight = type === "weight" ? latest?.value : weight.data?.items[0]?.value;
  const bmi = latestWeight && current?.heightCm ? calcBmi(latestWeight, current.heightCm) : null;

  return (
    <>
      <PageHeader title="Health tracking" subtitle={current ? `Track measurements over time for ${current.fullName}.` : undefined}
        actions={canEdit ? <Button onClick={() => setOpen(true)}><Plus className="size-4" aria-hidden />Add reading</Button> : undefined} />
      <Tabs value={type} onChange={setType} tabs={(Object.keys(METRICS) as MetricKey[]).map((k) => ({ id: k, label: METRICS[k].label }))} />

      {q.isLoading ? <ListSkeleton rows={3} /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !items.length ? (
        <EmptyState icon={<Plus className="size-6" />} title={`No ${m.label.toLowerCase()} readings yet`} body="Add a reading to start building a chart." action={canEdit ? <Button onClick={() => setOpen(true)}><Plus className="size-4" />Add reading</Button> : undefined} />
      ) : (
        <div className="space-y-6">
          <Card className="p-5">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div><p className="text-sm text-muted">Latest · {fmtDate(latest.measuredAt, true)}</p><p className="font-display text-4xl font-semibold text-teal-900">{latest.value}{latest.value2 != null ? `/${latest.value2}` : ""} <span className="text-lg font-normal text-muted">{m.unit}</span></p></div>
              {type === "blood_pressure" && <p className="flex gap-3 text-xs text-muted"><span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-full bg-teal-600" />Systolic</span><span className="inline-flex items-center gap-1"><i className="size-2.5 rounded-full bg-amber-accent" />Diastolic</span></p>}
            </div>
            {points.length > 1 ? <LineChart points={points} unit={m.unit} /> : <p className="py-6 text-center text-sm text-ink-soft">Add another reading to see a trend.</p>}
          </Card>
          {type === "weight" && bmi && (
            <Card className="flex flex-wrap items-center justify-between gap-3 p-5"><div><p className="text-sm text-muted">BMI (using height {current!.heightCm} cm)</p><p className="font-display text-3xl font-semibold">{bmi.bmi}</p></div><Badge tone={bmi.category === "normal" ? "ok" : "warn"}>{bmi.category} · WHO Asian cut-offs</Badge></Card>
          )}
          {type === "weight" && !current?.heightCm && <Notice tone="info">Add this person’s height in Family & caregivers to see BMI.</Notice>}
          <section><h2 className="mb-3 font-display text-xl font-semibold text-teal-900">History</h2>
            <ul className="space-y-2">{items.map((r) => (
              <li key={r.id}><Card className="flex items-center justify-between gap-3 p-3.5">
                <div><p className="font-medium tabular-nums">{r.value}{r.value2 != null ? `/${r.value2}` : ""} {m.unit}{r.context ? <span className="ml-2 text-xs font-normal text-muted">{r.context.replace("_", " ")}</span> : null}</p><p className="text-xs text-muted">{fmtDate(r.measuredAt, true)}{r.note ? ` · ${r.note}` : ""}</p></div>
                {canDelete && <button aria-label="Delete reading" onClick={() => setToDelete(r)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
              </Card></li>
            ))}</ul></section>
        </div>
      )}

      <p className="mt-8 text-xs text-muted">Trackers and calculators are for information only and do not replace a diagnosis. Talk to a doctor about any reading that worries you.</p>

      <FormModal open={open} onClose={() => { setOpen(false); create.reset(); }} title={`Add ${m.label.toLowerCase()} reading`} fields={fields}
        initial={{ measuredAt: nowLocal() }} busy={create.isPending} error={create.error ? errorText(create.error) : undefined}
        fieldErrors={create.error instanceof ApiError ? create.error.details : undefined}
        onSubmit={(body) => create.mutate({ body: { ...body, metricType: type, unit: UNIT_CODE[type] } }, { onSuccess: () => setOpen(false) })} />
      <ConfirmDialog open={!!toDelete} title="Delete this reading?" body="This cannot be undone." busy={del.isPending} onClose={() => setToDelete(null)} onConfirm={() => del.mutate({ id: toDelete.id }, { onSuccess: () => setToDelete(null) })} />
    </>
  );
}
