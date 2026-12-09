"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { emptySchedule, ScheduleEditor, scheduleError, toApi, type ScheduleDraft } from "@/components/schedule-editor";
import { Badge, Button, Card, ConfirmDialog, ErrorState, Input, ListSkeleton, Notice, Select, Textarea, useToast, cn } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { flagText, SCAN_STATUS, type EngineMedicine, type EngineResult, type FieldRes } from "@/lib/scan";
import { useMembers } from "@/lib/hooks";

interface Item { medicineName: string; strength: string; dosageForm: string; route: string; dose: string; dosePattern: string; frequencyText: string; timing: string; durationDays: string; instructions: string; refill: string; verified: boolean; src?: EngineMedicine }
interface Draft { patientName: string; doctorName: string; doctorSpecialty: string; chamber: string; issuedDate: string; diagnosis: string; advice: string; followUp: string; testsText: string; items: Item[] }

const v = (f?: FieldRes | null) => f?.value ?? "";
const TIMING = [{ value: "", label: "Not stated" }, { value: "before_meal", label: "Before meal" }, { value: "after_meal", label: "After meal" }, { value: "with_meal", label: "With meal" }, { value: "any", label: "Any time" }];

function fromEngine(r: EngineResult): Draft {
  const f = r.fields;
  return {
    patientName: v(f.patient_name), doctorName: v(f.doctor_name), doctorSpecialty: v(f.doctor_specialty), chamber: v(f.facility), issuedDate: v(f.prescription_date),
    diagnosis: v(f.diagnosis), advice: v(f.advice), followUp: v(f.follow_up), testsText: r.tests.map((t) => t.value).filter(Boolean).join("\n"),
    items: r.medicines.map((m) => ({
      medicineName: v(m.name), strength: v(m.strength), dosageForm: v(m.dose_form), route: v(m.route), dose: v(m.dose), dosePattern: v(m.dose_pattern), frequencyText: v(m.frequency),
      timing: v(m.timing), durationDays: v(m.duration), instructions: v(m.instructions), refill: v(m.refill), verified: false, src: m,
    })),
  };
}
function fromReviewed(d: any, r: EngineResult | null): Draft {
  return {
    patientName: d.patientName ?? "", doctorName: d.doctorName ?? "", doctorSpecialty: d.doctorSpecialty ?? "", chamber: d.chamber ?? "", issuedDate: d.issuedDate ? String(d.issuedDate).slice(0, 10) : "",
    diagnosis: d.diagnosis ?? "", advice: d.advice ?? "", followUp: d.followUp ?? "", testsText: (d.tests ?? []).join("\n"),
    items: (d.items ?? []).map((i: any, k: number) => ({ medicineName: i.medicineName ?? "", strength: i.strength ?? "", dosageForm: i.dosageForm ?? "", route: i.route ?? "", dose: i.dose ?? "", dosePattern: i.dosePattern ?? "", frequencyText: i.frequencyText ?? "", timing: i.timing ?? "", durationDays: i.durationDays ? String(i.durationDays) : "", instructions: i.instructions ?? "", refill: i.refill ?? "", verified: !!i.verified, src: r?.medicines[k] })),
  };
}
const blankItem = (): Item => ({ medicineName: "", strength: "", dosageForm: "", route: "", dose: "", dosePattern: "", frequencyText: "", timing: "", durationDays: "", instructions: "", refill: "", verified: false });

function payload(d: Draft, requireVerified: boolean) {
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    patientName: opt(d.patientName), doctorName: opt(d.doctorName), doctorSpecialty: opt(d.doctorSpecialty), chamber: opt(d.chamber), issuedDate: opt(d.issuedDate),
    diagnosis: opt(d.diagnosis), advice: opt(d.advice), followUp: opt(d.followUp), tests: d.testsText.split("\n").map((t) => t.trim()).filter(Boolean),
    items: d.items.filter((i) => i.medicineName.trim() || !requireVerified).map((i) => ({
      medicineName: i.medicineName.trim(), strength: opt(i.strength), dosageForm: opt(i.dosageForm), route: opt(i.route), dose: opt(i.dose), dosePattern: opt(i.dosePattern), frequencyText: opt(i.frequencyText),
      timing: opt(i.timing), durationDays: i.durationDays.trim() ? Number(i.durationDays) : undefined, instructions: opt(i.instructions), refill: opt(i.refill), verified: i.verified,
    })),
  };
}

/** Confidence chip: colour + words (never colour alone). */
function Conf({ f }: { f?: FieldRes }) {
  if (!f) return null;
  if (f.value === null) return <span className="text-[11px] text-muted">Not found — fill in if it’s on the paper</span>;
  const bad = f.flags.some((x) => !["cross_checked", "from_pattern", "fraction"].includes(x));
  const tone = f.confidence >= 0.9 && !bad ? "text-ok" : f.confidence >= 0.8 ? "text-warn" : "text-danger";
  const label = f.confidence >= 0.9 && !bad ? "Looks clear" : f.confidence >= 0.8 ? "Please check" : "Hard to read — check carefully";
  return <span className={cn("text-[11px] font-medium", tone)} title={flagText(f.flags)}>{label} · {Math.round(f.confidence * 100)}%{flagText(f.flags) ? ` · ${flagText(f.flags)}` : ""}</span>;
}

function Labeled({ label, f, children }: { label: string; f?: FieldRes; children: React.ReactNode }) {
  return <div className="space-y-1">{children}{f !== undefined && <Conf f={f} />}<span className="sr-only">{label}</span></div>;
}

function Review({ scan, memberId, canEdit }: { scan: any; memberId: string; canEdit: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const result: EngineResult | null = scan.result;
  const [d, setD] = useState<Draft>(() => (scan.reviewed ? fromReviewed(scan.reviewed, result) : result ? fromEngine(result) : fromEngine({ fields: {}, medicines: [], tests: [], warnings: [], ocr: { backends: [], mean_confidence: null }, raw_text: "" })));
  const [busy, setBusy] = useState<"" | "save" | "confirm">("");
  const [err, setErr] = useState("");
  const [fieldErr, setFieldErr] = useState<Record<string, string[]>>({});
  const base = `members/${memberId}/scans/${scan.id}`;
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const setItem = (i: number, patch: Partial<Item>) => setD((x) => ({ ...x, items: x.items.map((it, k) => (k === i ? { ...it, ...patch, ...("verified" in patch ? {} : { verified: false }) } : it)) }));
  const flagged = d.items.filter((i) => i.src?.needs_review && !i.verified).length;
  const allVerified = d.items.length > 0 ? d.items.every((i) => i.verified && i.medicineName.trim()) : d.testsText.trim().length > 0;

  const submit = async (kind: "save" | "confirm") => {
    setBusy(kind); setErr(""); setFieldErr({});
    try {
      if (kind === "save") { await api(`${base}/review`, { method: "PATCH", body: payload(d, false) }); toast("Draft saved"); }
      else { await api(`${base}/confirm`, { method: "POST", body: payload(d, true) }); toast("Prescription confirmed"); }
      void qc.invalidateQueries({ queryKey: ["scan", scan.id] });
      void qc.invalidateQueries({ queryKey: ["m", memberId] });
    } catch (e) { if (e instanceof ApiError && e.details) setFieldErr(e.details); setErr(errorText(e)); }
    setBusy("");
  };

  const fileUrl = `/api/proxy/${base}/file`;
  const isPdf = scan.file?.mimeType === "application/pdf";
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="lg:sticky lg:top-6 lg:self-start">
        <Card className="p-3">
          <p className="mb-2 px-1 text-sm font-medium">Original prescription</p>
          {isPdf ? <iframe src={fileUrl} title="Original prescription (PDF)" className="h-[70vh] w-full rounded-xl border border-line" />
            : /* eslint-disable-next-line @next/next/no-img-element */ <img src={fileUrl} alt="Your uploaded prescription" className="max-h-[75vh] w-full rounded-xl border border-line object-contain" />}
          <p className="mt-2 px-1 text-xs text-muted">Compare each detail on the right with this image. The original is kept unchanged.</p>
        </Card>
      </div>

      <div className="space-y-5">
        {result?.warnings?.length ? <Notice tone="warn" title="Reading quality">{result.warnings.map((w) => ({ blurry_image: "The photo looks blurry.", low_resolution: "The photo has low resolution.", low_contrast: "Low contrast.", low_mean_ocr_confidence: "Much of the text was hard to read.", no_medicines_detected: "No medicines were detected — add them by hand from the image.", image_quality_may_reduce_accuracy: "Image quality may reduce accuracy." } as Record<string, string>)[w] ?? null).filter(Boolean).join(" ")}</Notice> : null}
        {flagged > 0 && <Notice tone="warn"><strong>{flagged} medicine{flagged === 1 ? "" : "s"} need{flagged === 1 ? "s" : ""} extra attention</strong> — marked below. Check against the image, correct anything wrong, then tick “I checked this”.</Notice>}
        {err && <Notice tone="danger">{err}</Notice>}

        <Card className="p-5">
          <h2 className="mb-3 font-semibold">Prescription details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Labeled label="Doctor" f={result?.fields.doctor_name}><Input label="Doctor" value={d.doctorName} onChange={(e) => set({ doctorName: e.target.value })} disabled={!canEdit} /></Labeled>
            <Labeled label="Specialty" f={result?.fields.doctor_specialty}><Input label="Specialty" value={d.doctorSpecialty} onChange={(e) => set({ doctorSpecialty: e.target.value })} disabled={!canEdit} /></Labeled>
            <Labeled label="Hospital / chamber" f={result?.fields.facility}><Input label="Hospital / chamber" value={d.chamber} onChange={(e) => set({ chamber: e.target.value })} disabled={!canEdit} /></Labeled>
            <Labeled label="Date" f={result?.fields.prescription_date}><Input label="Prescription date" type="date" value={d.issuedDate} onChange={(e) => set({ issuedDate: e.target.value })} disabled={!canEdit} error={fieldErr.issuedDate?.[0]} /></Labeled>
            <Labeled label="Patient" f={result?.fields.patient_name}><Input label="Patient name on the prescription" value={d.patientName} onChange={(e) => set({ patientName: e.target.value })} disabled={!canEdit} /></Labeled>
            <Labeled label="Diagnosis" f={result?.fields.diagnosis}><Input label="Diagnosis" value={d.diagnosis} onChange={(e) => set({ diagnosis: e.target.value })} disabled={!canEdit} /></Labeled>
            <div className="sm:col-span-2"><Labeled label="Advice" f={result?.fields.advice}><Textarea label="Advice" value={d.advice} onChange={(e) => set({ advice: e.target.value })} disabled={!canEdit} /></Labeled></div>
            <div className="sm:col-span-2"><Labeled label="Follow-up" f={result?.fields.follow_up}><Input label="Follow-up" value={d.followUp} onChange={(e) => set({ followUp: e.target.value })} disabled={!canEdit} /></Labeled></div>
            <div className="sm:col-span-2"><Textarea label="Tests advised" hint="One per line" value={d.testsText} onChange={(e) => set({ testsText: e.target.value })} disabled={!canEdit} /></div>
          </div>
        </Card>

        <h2 className="font-display text-xl font-semibold text-teal-900">Medicines ({d.items.length})</h2>
        {d.items.map((it, i) => {
          const s = it.src;
          return (
            <Card key={i} className={cn("p-5", s?.needs_review && !it.verified && "border-warn/40")}>
              <div className="mb-3 flex items-start justify-between gap-2">
                <div>{s && <p className="text-xs text-muted">Read from: “{s.raw_text}”</p>}{s?.generic_suggestion && <p className="mt-0.5 text-xs text-info">Possible generic: {s.generic_suggestion.generic} <span className="text-muted">(a suggestion only, not verified)</span></p>}</div>
                {canEdit && <button aria-label="Remove medicine" onClick={() => set({ items: d.items.filter((_, k) => k !== i) })} className="grid size-9 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Labeled label="Medicine name" f={s?.name}><Input label="Medicine name (as printed)" value={it.medicineName} onChange={(e) => setItem(i, { medicineName: e.target.value })} disabled={!canEdit} /></Labeled></div>
                <Labeled label="Strength" f={s?.strength}><Input label="Strength" value={it.strength} onChange={(e) => setItem(i, { strength: e.target.value })} disabled={!canEdit} /></Labeled>
                <Labeled label="Form" f={s?.dose_form}><Input label="Form" value={it.dosageForm} onChange={(e) => setItem(i, { dosageForm: e.target.value })} disabled={!canEdit} placeholder="tablet, syrup…" /></Labeled>
                <Labeled label="Dose pattern" f={s?.dose_pattern}><Input label="Dose pattern" value={it.dosePattern} onChange={(e) => setItem(i, { dosePattern: e.target.value })} disabled={!canEdit} placeholder="1+0+1" hint="morning + noon + night" error={fieldErr.items?.[0]?.includes("dosePattern") ? "Use a format like 1+0+1" : undefined} /></Labeled>
                <Labeled label="Frequency" f={s?.frequency}><Input label="Frequency" value={it.frequencyText} onChange={(e) => setItem(i, { frequencyText: e.target.value })} disabled={!canEdit} placeholder="OD, BD, TDS, QID, HS, SOS" /></Labeled>
                <Labeled label="Dose" f={s?.dose}><Input label="Amount per dose" value={it.dose} onChange={(e) => setItem(i, { dose: e.target.value })} disabled={!canEdit} /></Labeled>
                <Labeled label="Food" f={s?.timing}><Select label="With food" value={it.timing} onChange={(e) => setItem(i, { timing: e.target.value })} options={TIMING} disabled={!canEdit} /></Labeled>
                <Labeled label="Duration" f={s?.duration}><Input label="Duration (days)" type="number" min={1} value={it.durationDays} onChange={(e) => setItem(i, { durationDays: e.target.value })} disabled={!canEdit} /></Labeled>
                <Labeled label="Route" f={s?.route}><Input label="Route" value={it.route} onChange={(e) => setItem(i, { route: e.target.value })} disabled={!canEdit} placeholder="oral, topical…" /></Labeled>
                <div className="sm:col-span-2"><Labeled label="Instructions" f={s?.instructions}><Input label="Instructions" value={it.instructions} onChange={(e) => setItem(i, { instructions: e.target.value })} disabled={!canEdit} /></Labeled></div>
              </div>
              {canEdit && (
                <label className={cn("mt-4 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-medium", it.verified ? "border-ok bg-ok-bg text-ok" : "border-line bg-paper")}>
                  <input type="checkbox" className="size-5 accent-teal-600" checked={it.verified} onChange={(e) => setItem(i, { verified: e.target.checked })} />I checked this medicine against the original
                </label>
              )}
            </Card>
          );
        })}
        {canEdit && <Button variant="secondary" onClick={() => set({ items: [...d.items, blankItem()] })}><Plus className="size-4" />Add a medicine I can see on the paper</Button>}

        {canEdit && (
          <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/95 p-4 shadow-pop backdrop-blur lg:bottom-4">
            <p className="text-sm text-ink-soft">{allVerified ? "Ready to confirm." : "Tick “I checked this” on every medicine to confirm."}</p>
            <div className="flex gap-2">
              <Button variant="secondary" loading={busy === "save"} onClick={() => submit("save")}>Save draft</Button>
              <Button loading={busy === "confirm"} disabled={!allVerified} onClick={() => submit("confirm")}><Check className="size-4" />Confirm prescription</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface Proposal { medicineName: string; strength: string | null; dosageForm: string | null; instructions: string | null; proposal: { manual: true; reason: string } | { manual: false; frequency: "daily" | "as_needed"; times: string[]; doseAmount: number; durationDays: number | null; basis: string } }

/** Step 2 — only reachable after confirmation. Proposals are suggestions; nothing exists until the user presses Create. */
function ScheduleStep({ scan, memberId, canEdit }: { scan: any; memberId: string; canEdit: boolean }) {
  const toast = useToast();
  const q = useQuery({ queryKey: ["scan-preview", scan.id], queryFn: () => api<{ prescriptionId: string; proposals: Proposal[] }>(`members/${memberId}/scans/${scan.id}/schedule-preview`) });
  const [drafts, setDrafts] = useState<Record<number, ScheduleDraft>>({});
  const [created, setCreated] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    if (!q.data) return;
    const init: Record<number, ScheduleDraft> = {};
    q.data.proposals.forEach((p, i) => { if (!p.proposal.manual) init[i] = { ...emptySchedule(), frequency: p.proposal.frequency, times: p.proposal.times }; });
    setDrafts(init);
  }, [q.data]);

  if (q.isLoading) return <ListSkeleton rows={2} />;
  if (q.error || !q.data) return <ErrorState message={errorText(q.error)} />;

  async function create(i: number, p: Proposal) {
    if (p.proposal.manual) return;
    const sd = drafts[i]!;
    const err = scheduleError(sd);
    if (err) return toast(err, "danger");
    setBusy(i);
    try {
      const start = new Date();
      const end = p.proposal.durationDays ? new Date(start.getTime() + (p.proposal.durationDays - 1) * 86_400_000) : undefined;
      await api(`members/${memberId}/medications`, { method: "POST", body: {
        name: p.medicineName, strength: p.strength ?? undefined, dosageForm: p.dosageForm ?? undefined, doseAmount: p.proposal.doseAmount, instructions: p.instructions ?? undefined,
        startDate: start.toISOString().slice(0, 10), ...(end ? { endDate: end.toISOString().slice(0, 10) } : {}), prescriptionId: q.data!.prescriptionId, schedules: [toApi(sd)],
      } });
      setCreated((c) => ({ ...c, [i]: true }));
      toast(`${p.medicineName} added to your medicines`);
    } catch (e) { toast(errorText(e), "danger"); }
    setBusy(null);
  }

  return (
    <div className="space-y-4">
      <Notice tone="ok" title="Prescription confirmed and saved">It’s now in your records. Below are <em>suggested</em> medicine schedules based on what you confirmed. Adjust the times, then add each one you want — nothing is created until you press the button.</Notice>
      {q.data.proposals.map((p, i) => (
        <Card key={i} className="p-5">
          <p className="font-medium">{p.medicineName}{p.strength ? <span className="font-normal text-muted"> {p.strength}</span> : null}</p>
          {p.proposal.manual ? (
            <div className="mt-2 space-y-2"><p className="text-sm text-ink-soft">{p.proposal.reason}</p><Link href="/app/medicines?new=1" className="text-sm font-medium text-teal-700 underline">Set up this medicine yourself</Link></div>
          ) : (
            <div className="mt-2 space-y-3">
              <p className="text-xs text-muted">Suggested from: {p.proposal.basis}{p.proposal.durationDays ? ` · for ${p.proposal.durationDays} days` : ""} · {p.proposal.doseAmount} per dose</p>
              {drafts[i] && <ScheduleEditor value={[drafts[i]!]} onChange={(v) => setDrafts((d) => ({ ...d, [i]: v[0] ?? drafts[i]! }))} />}
              {created[i] ? <Badge tone="ok">Added to your medicines</Badge> : canEdit ? <Button loading={busy === i} onClick={() => create(i, p)}><Plus className="size-4" />Add to my medicines</Button> : null}
            </div>
          )}
        </Card>
      ))}
      <Link href="/app/medicines" className="inline-block text-sm font-medium text-teal-700 underline">Go to my medicines</Link>
    </div>
  );
}

export default function ScanDetail() {
  const { id } = useParams<{ id: string }>();
  const { current, canEdit, canDelete } = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const mid = current?.id;
  const q = useQuery({
    queryKey: ["scan", id], enabled: !!mid, queryFn: () => api<{ scan: any }>(`members/${mid}/scans/${id}`),
    refetchInterval: (query) => (["queued", "processing"].includes((query.state.data as any)?.scan?.status) ? 3000 : false),
  });
  const [del, setDel] = useState(false);
  const [busy, setBusy] = useState(false);
  const scan = q.data?.scan;

  async function act(path: string, method: "POST" | "DELETE", msg: string) {
    setBusy(true);
    try { await api(`members/${mid}/scans/${id}${path}`, { method }); toast(msg); void qc.invalidateQueries({ queryKey: ["scan", id] }); void qc.invalidateQueries({ queryKey: ["m", mid] }); if (method === "DELETE") window.location.assign("/app/scan"); }
    catch (e) { toast(errorText(e), "danger"); }
    setBusy(false);
  }

  if (q.isLoading || !mid) return <ListSkeleton rows={3} />;
  if (q.error || !scan) return <ErrorState message={q.error ? errorText(q.error) : "Scan not found."} />;
  const st = SCAN_STATUS[scan.status] ?? { label: scan.status, tone: "neutral" as const };

  return (
    <>
      <Link href="/app/scan" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />All scans</Link>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3"><h1 className="font-display text-3xl font-semibold text-teal-900">Review prescription</h1><Badge tone={st.tone}>{st.label}</Badge></div>
        {canDelete && scan.status !== "processing" && <Button variant="secondary" className="text-danger" onClick={() => setDel(true)}><Trash2 className="size-4" />Delete scan</Button>}
      </div>

      {(scan.status === "queued" || scan.status === "processing") && (
        <Card className="flex items-center gap-4 p-6"><Loader2 className="size-6 animate-spin text-info" aria-hidden /><div><p className="font-medium">We’re reading your prescription…</p><p className="text-sm text-ink-soft">This usually takes under a minute. You can leave this page; it will be here when you return.</p></div></Card>
      )}
      {scan.status === "failed" && (
        <div className="space-y-4"><Notice tone="danger" title="We couldn’t read this prescription">{scan.lastError ?? "Analysis failed."} Try again, or upload a clearer photo (flat, in good light).</Notice>
          {canEdit && <Button loading={busy} onClick={() => act("/retry", "POST", "Retrying…")}><RotateCcw className="size-4" />Try again</Button>}</div>
      )}
      {scan.status === "rejected" && <Notice tone="info">You rejected this scan. Nothing was saved.</Notice>}
      {scan.status === "needs_review" && (
        <>
          <Review scan={scan} memberId={mid} canEdit={canEdit} />
          {canEdit && <div className="mt-6 text-center"><button className="text-sm text-muted underline" onClick={() => act("/reject", "POST", "Scan rejected")}><AlertTriangle className="mr-1 inline size-3.5" />This isn’t right — reject this scan</button></div>}
        </>
      )}
      {scan.status === "confirmed" && <ScheduleStep scan={scan} memberId={mid} canEdit={canEdit} />}
      <ConfirmDialog open={del} title="Delete this scan?" body="The scan and its analysis are removed. If you confirmed it, the saved prescription record stays." busy={busy} onClose={() => setDel(false)} onConfirm={() => act("", "DELETE", "Scan deleted")} />
    </>
  );
}
