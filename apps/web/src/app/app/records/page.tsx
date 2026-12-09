"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileImage, FileText, Paperclip, Plus } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { FormFields, readForm, type FieldDef } from "@/components/crud";
import { FileInput, validateFile } from "@/components/file-input";
import { Badge, Button, Card, EmptyState, ErrorState, fmtDate, ListSkeleton, Modal, Notice, PageHeader, SearchBox, Select, useToast } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { RECORD_TYPES } from "@/lib/constants";
import { useMemberQuery, useMembers } from "@/lib/hooks";
import { useQueryClient } from "@tanstack/react-query";

const FIELDS: FieldDef[] = [
  { name: "title", label: "Title", required: true, placeholder: "e.g. Blood test – March" },
  { name: "recordType", label: "Type", type: "select", half: true, options: RECORD_TYPES.map(([value, label]) => ({ value, label })) },
  { name: "recordDate", label: "Date on document", type: "date", required: true, half: true },
  { name: "providerName", label: "Doctor / hospital / lab" },
  { name: "description", label: "Notes", type: "textarea" },
];

function RecordsInner() {
  const { current, canEdit } = useMembers();
  const params = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const [err, setErr] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>();

  useEffect(() => { if (params.get("new") && canEdit) setOpen(true); }, [params, canEdit]);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);

  const list = useMemberQuery<{ items: any[]; total: number; limit: number }>("records", { q: dq, recordType: type, page, limit: 20 });

  async function submit(form: HTMLFormElement) {
    const fe = validateFile(file);
    if (fe) return setFileErr(fe);
    setBusy(true); setErr(""); setFieldErrors(undefined);
    let created: { item: { id: string } } | null = null;
    try {
      const made = await api<{ item: { id: string } }>(`members/${current!.id}/records`, { method: "POST", body: readForm(form, FIELDS, false) });
      created = made;
      if (file) await api(`members/${current!.id}/records/${made.item.id}/file`, { method: "PUT", raw: file, contentType: file.type });
      toast("Record saved");
      void qc.invalidateQueries({ queryKey: ["m", current!.id] });
      setOpen(false); setFile(null); setInputKey((k) => k + 1);
    } catch (e) {
      if (created) {
        // The record exists but the file failed: tell the user precisely, keep the record.
        toast("Record saved, but the file could not be uploaded. Open the record to try again.", "danger");
        void qc.invalidateQueries({ queryKey: ["m", current!.id] });
        setOpen(false);
      } else {
        if (e instanceof ApiError) setFieldErrors(e.details);
        setErr(errorText(e));
      }
    }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Medical records" subtitle={current ? `Prescriptions, reports and documents for ${current.fullName}.` : undefined}
        actions={canEdit ? <Button onClick={() => { setOpen(true); setErr(""); }}><Plus className="size-4" aria-hidden />Add record</Button> : undefined} />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <SearchBox placeholder="Search records…" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-sm" />
        <div className="sm:w-56"><Select label="" aria-label="Filter by type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} options={[{ value: "", label: "All types" }, ...RECORD_TYPES.map(([value, label]) => ({ value, label }))]} /></div>
      </div>

      {list.isLoading ? <ListSkeleton /> : list.error ? <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} /> : !list.data?.items.length ? (
        <EmptyState icon={<FileText className="size-6" />} title={dq || type ? "No records match" : "No records yet"} body={dq || type ? "Try a different search or filter." : "Upload prescriptions, lab reports and scans so they’re always at hand."}
          action={!dq && !type && canEdit ? <Button onClick={() => setOpen(true)}><Plus className="size-4" />Add your first record</Button> : undefined} />
      ) : (
        <>
          <ul className="space-y-3">{list.data.items.map((r) => (
            <li key={r.id}><Link href={`/app/records/${r.id}`}><Card className="flex items-center gap-4 p-4 transition hover:border-teal-200 hover:shadow-pop">
              <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700">{r.file?.mimeType?.startsWith("image") ? <FileImage className="size-5" /> : <FileText className="size-5" />}</div>
              <div className="min-w-0 flex-1"><p className="truncate font-medium">{r.title}</p><p className="truncate text-xs text-muted">{fmtDate(r.recordDate)}{r.providerName ? ` · ${r.providerName}` : ""}</p></div>
              <div className="flex shrink-0 items-center gap-2">{r.file && <Paperclip className="size-4 text-muted" aria-label="Has attachment" />}<Badge tone="teal">{r.recordType.replace("_", " ")}</Badge></div>
            </Card></Link></li>
          ))}</ul>
          {list.data.total > list.data.limit && (
            <div className="mt-4 flex items-center justify-between text-sm text-ink-soft">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page} of {Math.ceil(list.data.total / list.data.limit)}</span>
              <Button variant="secondary" size="sm" disabled={page * list.data.limit >= list.data.total} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Add a record" wide>
        <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }} className="space-y-5">
          {err && <Notice tone="danger">{err}</Notice>}
          <FormFields fields={FIELDS} errors={fieldErrors} initial={{ recordType: "prescription" }} />
          <FileInput key={inputKey} onChange={(f) => { setFile(f); setFileErr(validateFile(f)); }} error={fileErr} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={busy}>Save record</Button></div>
        </form>
      </Modal>
    </>
  );
}
export default function Records() {
  return <Suspense><RecordsInner /></Suspense>;
}
