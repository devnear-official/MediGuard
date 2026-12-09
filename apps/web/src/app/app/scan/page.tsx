"use client";

import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, ScanLine, Upload } from "lucide-react";
import { useEffect, useState } from "react";
import { FileInput, validateFile } from "@/components/file-input";
import { Badge, Button, Card, EmptyState, ErrorState, fmtDate, ListSkeleton, Notice, PageHeader, useToast, type Tone } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMemberQuery, useMembers } from "@/lib/hooks";
import { SCAN_STATUS } from "@/lib/scan";

export default function ScanPage() {
  const { current, canEdit } = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [inputKey, setInputKey] = useState(0);
  // poll while anything is still being analysed
  const q = useMemberQuery<{ items: any[] }>("scans");
  const active = q.data?.items.some((s) => s.status === "queued" || s.status === "processing");
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(() => void q.refetch(), 3500);
    return () => clearTimeout(t);
  }, [active, q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  async function upload() {
    const fe = validateFile(file);
    if (fe || !file) return setFileErr(fe ?? "Choose a prescription photo or PDF first.");
    setBusy(true); setErr("");
    try {
      await api(`members/${current!.id}/scans`, { method: "PUT", raw: file, contentType: file.type });
      toast("Uploaded. Analysis started.");
      setFile(null);
      setInputKey((k) => k + 1);
      void qc.invalidateQueries({ queryKey: ["m", current!.id] });
    } catch (e) { setErr(errorText(e)); }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Prescription scanner" subtitle="Upload a prescription. We read it for you — you check every detail before anything is saved." />
      <div className="mb-6"><Notice tone="warn" title="Always check the result">Automatic reading can make mistakes, especially with handwriting. Nothing is saved to your records, and no medicine schedule is created, until you review and confirm each detail yourself.</Notice></div>

      {canEdit && (
        <Card className="mb-8 p-5">
          <h2 className="mb-3 font-semibold">New scan for {current?.fullName}</h2>
          {err && <div className="mb-3"><Notice tone="danger">{err}</Notice></div>}
          <FileInput key={inputKey} onChange={(f) => { setFile(f); setFileErr(validateFile(f)); }} error={fileErr} />
          <Button className="mt-4" loading={busy} disabled={!file} onClick={upload}><Upload className="size-4" aria-hidden />Upload & analyse</Button>
          <p className="mt-3 text-xs text-muted">Tips: lay the paper flat, use good light, fill the frame, avoid shadows and glare.</p>
        </Card>
      )}

      <h2 className="mb-3 font-display text-xl font-semibold text-teal-900">Your scans</h2>
      {q.isLoading ? <ListSkeleton rows={3} /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data?.items.length ? (
        <EmptyState icon={<ScanLine className="size-6" />} title="No scans yet" body="Your uploaded prescriptions and their review status will appear here." />
      ) : (
        <ul className="space-y-3">{q.data.items.map((s) => {
          const st = SCAN_STATUS[s.status] ?? { label: s.status, tone: "neutral" as Tone };
          const Icon = s.status === "confirmed" ? CheckCircle2 : s.status === "failed" ? AlertTriangle : s.status === "needs_review" ? ScanLine : Loader2;
          return (
            <li key={s.id}><Link href={`/app/scan/${s.id}`}><Card className="flex items-center justify-between gap-3 p-4 transition hover:border-teal-200">
              <div className="flex items-center gap-3"><Icon className={`size-5 ${["queued", "processing"].includes(s.status) ? "animate-spin text-info" : "text-teal-700"}`} aria-hidden /><div><p className="font-medium">Prescription scan</p><p className="text-xs text-muted">{fmtDate(s.createdAt, true)}</p></div></div>
              <Badge tone={st.tone}>{st.label}</Badge>
            </Card></Link></li>
          );
        })}</ul>
      )}
    </>
  );
}
