"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, ExternalLink, Pencil, Trash2, Upload } from "lucide-react";
import { Suspense, useState } from "react";
import { FormModal, type FieldDef } from "@/components/crud";
import { FileInput, validateFile } from "@/components/file-input";
import { Badge, Button, Card, ConfirmDialog, ErrorState, fmtDate, ListSkeleton, Modal, Notice, useToast } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { RECORD_TYPES } from "@/lib/constants";
import { useMembers } from "@/lib/hooks";

const FIELDS: FieldDef[] = [
  { name: "title", label: "Title", required: true },
  { name: "recordType", label: "Type", type: "select", half: true, options: RECORD_TYPES.map(([value, label]) => ({ value, label })) },
  { name: "recordDate", label: "Date on document", type: "date", required: true, half: true },
  { name: "providerName", label: "Doctor / hospital / lab" },
  { name: "description", label: "Notes", type: "textarea" },
];

function Detail() {
  const { id } = useParams<{ id: string }>();
  const mParam = useSearchParams().get("m");
  const { current, members, canEdit: curEdit, canDelete: curDelete } = useMembers();
  const memberId = mParam ?? current?.id;
  const member = members.find((m) => m.id === memberId);
  const canEdit = member ? member.accessLevel !== "viewer" : curEdit;
  const canDelete = member ? ["owner", "manager"].includes(member.accessLevel) : curDelete;
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [del, setDel] = useState(false);
  const [upload, setUpload] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState<ApiError | null>(null);

  const base = `members/${memberId}/records/${id}`;
  const q = useQuery({ queryKey: ["m", memberId, "record", id], queryFn: () => api<{ item: any }>(base), enabled: !!memberId });
  const r = q.data?.item;
  const fileUrl = `/api/proxy/${base}/file`;
  const refresh = () => qc.invalidateQueries({ queryKey: ["m", memberId] });

  async function save(body: Record<string, unknown>) {
    setBusy(true); setSaveErr(null);
    try { await api(base, { method: "PATCH", body }); toast("Record updated"); await refresh(); setEdit(false); }
    catch (e) { setSaveErr(e instanceof ApiError ? e : null); toast(errorText(e), "danger"); }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    try { await api(base, { method: "DELETE" }); toast("Record deleted"); await refresh(); router.replace("/app/records"); }
    catch (e) { toast(errorText(e), "danger"); setBusy(false); }
  }
  async function replaceFile() {
    const fe = validateFile(file);
    if (fe || !file) return setFileErr(fe ?? "Choose a file first.");
    setBusy(true);
    try { await api(`${base}/file`, { method: "PUT", raw: file, contentType: file.type }); toast("File uploaded"); await refresh(); setUpload(false); setFile(null); }
    catch (e) { setFileErr(errorText(e)); }
    setBusy(false);
  }

  if (q.isLoading) return <ListSkeleton rows={3} />;
  if (q.error || !r) return <ErrorState message={q.error ? errorText(q.error) : "Record not found."} />;
  const isImg = r.file?.mimeType?.startsWith("image/");

  return (
    <>
      <Link href="/app/records" className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-teal-700 hover:underline"><ArrowLeft className="size-4" aria-hidden />All records</Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="font-display text-3xl font-semibold text-teal-900">{r.title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ink-soft"><Badge tone="teal">{r.recordType.replace("_", " ")}</Badge>{fmtDate(r.recordDate)}{r.providerName ? ` · ${r.providerName}` : ""}</p></div>
        <div className="flex gap-2">
          {canEdit && <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="size-4" aria-hidden />Edit</Button>}
          {canDelete && <Button variant="secondary" className="text-danger" onClick={() => setDel(true)}><Trash2 className="size-4" aria-hidden />Delete</Button>}
        </div>
      </div>
      {r.description && <Card className="mb-5 p-5 text-sm leading-relaxed">{r.description}</Card>}

      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Document</h2>
          <div className="flex flex-wrap gap-2">
            {r.file && <><a href={fileUrl} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-medium hover:bg-teal-50"><ExternalLink className="size-4" aria-hidden />Open</a>
              <a href={`${fileUrl}?download=1`} className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line px-3 text-sm font-medium hover:bg-teal-50"><Download className="size-4" aria-hidden />Download</a></>}
            {canEdit && <Button size="sm" variant="secondary" onClick={() => setUpload(true)}><Upload className="size-4" aria-hidden />{r.file ? "Replace file" : "Attach file"}</Button>}
          </div>
        </div>
        {!r.file ? <p className="rounded-xl bg-paper p-6 text-center text-sm text-ink-soft">No file attached to this record.</p>
          : isImg ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={fileUrl} alt={`Scan of ${r.title}`} className="mx-auto max-h-[70vh] rounded-xl border border-line object-contain" />
          : <iframe src={fileUrl} title={`PDF: ${r.title}`} className="h-[70vh] w-full rounded-xl border border-line" />}
        {r.file && <p className="mt-2 text-xs text-muted">{r.file.mimeType} · {(r.file.size / 1024).toFixed(0)} KB</p>}
      </Card>
      {r.recordType === "lab_report" && <div className="mt-5"><Notice tone="info">To see which values fall outside the printed reference range, enter them under <Link href="/app/labs" className="font-medium underline">Lab results</Link>.</Notice></div>}

      <FormModal open={edit} onClose={() => setEdit(false)} title="Edit record" fields={FIELDS} initial={r} busy={busy} onSubmit={save} fieldErrors={saveErr?.details} />
      <ConfirmDialog open={del} title="Delete this record?" body="The record and its attached file will be permanently removed." busy={busy} onClose={() => setDel(false)} onConfirm={remove} />
      <Modal open={upload} onClose={() => setUpload(false)} title={r.file ? "Replace file" : "Attach a file"}>
        <div className="space-y-4"><FileInput onChange={(f) => { setFile(f); setFileErr(validateFile(f)); }} error={fileErr} />
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setUpload(false)}>Cancel</Button><Button loading={busy} onClick={replaceFile}>Upload</Button></div></div>
      </Modal>
    </>
  );
}
export default function RecordDetail() {
  return <Suspense fallback={<ListSkeleton rows={3} />}><Detail /></Suspense>;
}
