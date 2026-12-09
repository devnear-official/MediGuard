"use client";

import { FlaskConical, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { LineChart } from "@/components/charts";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, fmtDate, Input, ListSkeleton, Modal, Notice, PageHeader, Textarea, toInputDate, type Tone } from "@/components/ui";
import { ApiError, errorText } from "@/lib/api";
import { useMemberMutation, useMemberQuery, useMembers } from "@/lib/hooks";

const FLAG: Record<string, { tone: Tone; label: string }> = {
  normal: { tone: "ok", label: "Within range" }, low: { tone: "warn", label: "Below range" }, high: { tone: "warn", label: "Above range" },
  critical_low: { tone: "danger", label: "Well below range" }, critical_high: { tone: "danger", label: "Well above range" }, unknown: { tone: "neutral", label: "No range" },
};
interface Row { testName: string; valueNumeric: string; unit: string; refLow: string; refHigh: string }
const blank = (): Row => ({ testName: "", valueNumeric: "", unit: "", refLow: "", refHigh: "" });
const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

function Trend({ test }: { test: string }) {
  const q = useMemberQuery<{ points: { date: string; value: number; unit?: string; refLow?: number; refHigh?: number }[] }>("labs-trend", { test });
  const pts = q.data?.points ?? [];
  if (pts.length < 2) return <p className="text-xs text-muted">Add this test from another report to see a trend.</p>;
  const last = pts[pts.length - 1]!;
  return <LineChart height={160} unit={last.unit} refLow={last.refLow} refHigh={last.refHigh} points={pts.map((p) => ({ x: +new Date(p.date), y: p.value }))} />;
}

export default function Labs() {
  const { canEdit, canDelete, current } = useMembers();
  const list = useMemberQuery<{ items: any[] }>("labs", { limit: 50 });
  const create = useMemberMutation("labs", { success: "Lab report saved" });
  const del = useMemberMutation("labs", { method: "DELETE", success: "Lab report deleted" });
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [localErr, setLocalErr] = useState("");
  const [toDelete, setToDelete] = useState<any>(null);
  const [trend, setTrend] = useState<string | null>(null);

  function submit(form: HTMLFormElement) {
    const f = new FormData(form);
    const filled = rows.filter((r) => r.testName.trim() || r.valueNumeric.trim());
    if (!filled.length) return setLocalErr("Add at least one test result.");
    if (filled.some((r) => !r.testName.trim())) return setLocalErr("Every result needs a test name.");
    if (filled.some((r) => r.valueNumeric.trim() !== "" && Number.isNaN(Number(r.valueNumeric)))) return setLocalErr("Values must be numbers.");
    setLocalErr("");
    const lab = String(f.get("labName") ?? "").trim(), date = String(f.get("reportDate") ?? "");
    create.mutate({ body: {
      ...(lab ? { labName: lab } : {}), ...(date ? { reportDate: date } : {}),
      results: filled.map((r) => ({ testName: r.testName.trim(), valueNumeric: num(r.valueNumeric), unit: r.unit.trim() || undefined, refLow: num(r.refLow), refHigh: num(r.refHigh) })),
    } }, { onSuccess: () => { setOpen(false); setRows([blank()]); } });
  }

  return (
    <>
      <PageHeader title="Lab results" subtitle={current ? `Enter report values for ${current.fullName} and see what falls outside the printed range.` : undefined}
        actions={canEdit ? <Button onClick={() => { setOpen(true); create.reset(); }}><Plus className="size-4" aria-hidden />Add lab report</Button> : undefined} />
      <div className="mb-6"><Notice tone="info" title="How to read this">Values are compared with the reference range <em>printed on your report</em>. A value outside the range is a prompt to ask your doctor — it is not a diagnosis, and many results outside range are harmless.</Notice></div>

      {list.isLoading ? <ListSkeleton /> : list.error ? <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} /> : !list.data?.items.length ? (
        <EmptyState icon={<FlaskConical className="size-6" />} title="No lab reports yet" body="Type in the values from a report to see them clearly and track changes over time." action={canEdit ? <Button onClick={() => setOpen(true)}><Plus className="size-4" />Add lab report</Button> : undefined} />
      ) : (
        <ul className="space-y-4">{list.data.items.map((l) => (
          <li key={l.id}><Card className="p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div><p className="font-medium">{l.labName || "Lab report"}</p><p className="text-xs text-muted">{fmtDate(l.reportDate ?? l.createdAt)} · {l.results.length} result{l.results.length === 1 ? "" : "s"}</p></div>
              {canDelete && <button aria-label="Delete lab report" onClick={() => setToDelete(l)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-sm">
                <caption className="sr-only">Results</caption>
                <thead><tr className="border-b border-line text-xs text-muted"><th className="pb-2 font-medium">Test</th><th className="pb-2 font-medium">Your value</th><th className="pb-2 font-medium">Reference range</th><th className="pb-2 font-medium">Status</th></tr></thead>
                <tbody>{l.results.map((r: any) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3"><button className="text-left font-medium text-teal-800 hover:underline" onClick={() => setTrend(trend === r.testName ? null : r.testName)} aria-expanded={trend === r.testName}>{r.testName}</button></td>
                    <td className="py-2.5 pr-3 tabular-nums">{r.valueNumeric ?? r.valueText ?? "—"} {r.unit ?? ""}</td>
                    <td className="py-2.5 pr-3 tabular-nums text-ink-soft">{r.refLow != null || r.refHigh != null ? `${r.refLow ?? ""}${r.refLow != null && r.refHigh != null ? " – " : r.refHigh != null ? "up to " : "from "}${r.refHigh ?? ""}` : "—"}</td>
                    <td className="py-2.5"><Badge tone={FLAG[r.flag]?.tone}>{FLAG[r.flag]?.label}</Badge></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {trend && l.results.some((r: any) => r.testName === trend) && <div className="mt-4 rounded-xl bg-paper p-4"><p className="mb-1 text-sm font-medium">{trend} over time</p><Trend test={trend} /></div>}
          </Card></li>
        ))}</ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add lab report" wide>
        <form noValidate onSubmit={(e) => { e.preventDefault(); submit(e.currentTarget); }} className="space-y-5">
          {(localErr || create.error) && <Notice tone="danger">{localErr || errorText(create.error)}</Notice>}
          <div className="grid gap-4 sm:grid-cols-2"><Input label="Lab name" name="labName" /><Input label="Report date" name="reportDate" type="date" defaultValue={toInputDate(new Date())} error={create.error instanceof ApiError ? create.error.details?.reportDate?.[0] : undefined} /></div>
          <fieldset className="space-y-3"><legend className="mb-1 text-sm font-medium">Results — copy exactly as printed</legend>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-paper/60 p-3 sm:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]">
                <input aria-label="Test name" placeholder="Test (e.g. Hemoglobin)" value={r.testName} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, testName: e.target.value } : x)))} className="col-span-2 rounded-lg border border-line px-3 py-2 text-sm sm:col-span-1" />
                {([["valueNumeric", "Value"], ["unit", "Unit"], ["refLow", "Range from"], ["refHigh", "Range to"]] as const).map(([k, ph]) => (
                  <input key={k} aria-label={ph} placeholder={ph} inputMode={k === "unit" ? "text" : "decimal"} value={r[k]} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} className="rounded-lg border border-line px-3 py-2 text-sm" />
                ))}
                <button type="button" aria-label="Remove row" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()])} className="grid size-10 place-items-center rounded-lg text-muted hover:bg-danger-bg hover:text-danger"><X className="size-4" /></button>
              </div>
            ))}
            {rows.length < 60 && <Button type="button" variant="secondary" size="sm" onClick={() => setRows([...rows, blank()])}><Plus className="size-4" />Add another test</Button>}
          </fieldset>
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={create.isPending}>Save report</Button></div>
        </form>
      </Modal>
      <ConfirmDialog open={!!toDelete} title="Delete this lab report?" body="The results will be permanently removed." busy={del.isPending} onClose={() => setToDelete(null)} onConfirm={() => del.mutate({ id: toDelete.id }, { onSuccess: () => setToDelete(null) })} />
    </>
  );
}
