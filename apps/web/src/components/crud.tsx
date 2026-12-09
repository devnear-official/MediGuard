"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, ListSkeleton, Modal, Notice, Select, Textarea, toInputDate } from "./ui";
import { ApiError, errorText } from "@/lib/api";
import { useMemberMutation, useMemberQuery, useMembers } from "@/lib/hooks";

export interface FieldDef {
  name: string;
  label: string;
  type?: "text" | "textarea" | "number" | "date" | "datetime" | "select" | "checkbox" | "lines";
  options?: { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  step?: string;
  min?: number;
  max?: number;
  placeholder?: string;
  /** For "lines": one list item per line (e.g. questions for the doctor). */
  half?: boolean;
}

const toLocalInput = (d?: string | Date | null) => {
  if (!d) return "";
  const x = new Date(d);
  const off = x.getTimezoneOffset() * 60_000;
  return new Date(+x - off).toISOString().slice(0, 16);
};

/** Reads a form into the JSON the API expects. Empty optional fields are omitted. */
export function readForm(form: HTMLFormElement, fields: FieldDef[], editing: boolean) {
  const f = new FormData(form);
  const out: Record<string, unknown> = {};
  for (const d of fields) {
    const raw = f.get(d.name);
    const s = typeof raw === "string" ? raw.trim() : "";
    switch (d.type) {
      case "checkbox": out[d.name] = raw === "on"; break;
      case "number": if (s !== "") out[d.name] = Number(s); break;
      case "date": if (s !== "") out[d.name] = s; break;
      case "datetime": if (s !== "") out[d.name] = new Date(s).toISOString(); break;
      case "lines": out[d.name] = s ? s.split("\n").map((x) => x.trim()).filter(Boolean) : []; break;
      default: if (s !== "") out[d.name] = s; else if (editing && (d.type === "text" || d.type === "textarea")) out[d.name] = "";
    }
  }
  return out;
}

export function FormFields({ fields, initial, errors }: { fields: FieldDef[]; initial?: Record<string, any>; errors?: Record<string, string[]> }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((d) => {
        const err = errors?.[d.name]?.[0];
        const v = initial?.[d.name];
        const wrap = (n: ReactNode) => <div key={d.name} className={d.half ? "" : "sm:col-span-2"}>{n}</div>;
        switch (d.type) {
          case "textarea": return wrap(<Textarea label={d.label} name={d.name} defaultValue={v ?? ""} hint={d.hint} error={err} required={d.required} />);
          case "lines": return wrap(<Textarea label={d.label} name={d.name} defaultValue={Array.isArray(v) ? v.join("\n") : ""} hint={d.hint ?? "One per line"} error={err} />);
          case "select": return wrap(<Select label={d.label} name={d.name} defaultValue={v ?? d.options?.[0]?.value} options={d.options ?? []} hint={d.hint} error={err} />);
          case "checkbox": return wrap(<label className="flex items-center gap-2.5 text-sm"><input type="checkbox" name={d.name} defaultChecked={!!v} className="size-4 accent-teal-600" />{d.label}</label>);
          case "number": return wrap(<Input label={d.label} name={d.name} type="number" inputMode="decimal" step={d.step ?? "any"} min={d.min} max={d.max} defaultValue={v ?? ""} hint={d.hint} error={err} required={d.required} placeholder={d.placeholder} />);
          case "date": return wrap(<Input label={d.label} name={d.name} type="date" defaultValue={toInputDate(v)} hint={d.hint} error={err} required={d.required} />);
          case "datetime": return wrap(<Input label={d.label} name={d.name} type="datetime-local" defaultValue={toLocalInput(v)} hint={d.hint} error={err} required={d.required} />);
          default: return wrap(<Input label={d.label} name={d.name} defaultValue={v ?? ""} hint={d.hint} error={err} required={d.required} placeholder={d.placeholder} />);
        }
      })}
    </div>
  );
}

export function FormModal({ open, onClose, title, fields, initial, busy, error, fieldErrors, onSubmit, submitLabel = "Save" }: {
  open: boolean; onClose: () => void; title: string; fields: FieldDef[]; initial?: Record<string, any>; busy?: boolean;
  error?: string; fieldErrors?: Record<string, string[]>; onSubmit: (body: Record<string, unknown>) => void; submitLabel?: string;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} wide>
      <form noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(readForm(e.currentTarget, fields, !!initial)); }} className="space-y-5">
        {error && <Notice tone="danger">{error}</Notice>}
        <FormFields fields={fields} initial={initial} errors={fieldErrors} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

interface CrudProps {
  resource: string;
  noun: string; // "appointment"
  icon: ReactNode;
  fields: FieldDef[];
  emptyBody: string;
  query?: Record<string, string | number | undefined>;
  render: (item: any) => ReactNode;
  /** Defaults applied when adding (e.g. status). */
  defaults?: Record<string, unknown>;
  readOnlyHint?: string;
}

/** List + add/edit/delete for any member-scoped resource, honouring the caller's permission level. */
export function CrudList({ resource, noun, icon, fields, emptyBody, query, render, defaults }: CrudProps) {
  const { canEdit, canDelete } = useMembers();
  const [page, setPage] = useState(1);
  const q = useMemberQuery<{ items: any[]; total: number; limit: number }>(resource, { ...query, page, limit: 25 });
  const create = useMemberMutation(resource, { success: `${cap(noun)} added` });
  const patch = useMemberMutation(resource, { method: "PATCH", success: `${cap(noun)} updated` });
  const del = useMemberMutation(resource, { method: "DELETE", success: `${cap(noun)} deleted` });
  const [editing, setEditing] = useState<any | "new" | null>(null);
  const [toDelete, setToDelete] = useState<any | null>(null);

  const errs = (m: typeof create) => (m.error instanceof ApiError ? m.error.details : undefined);
  const close = () => { setEditing(null); create.reset(); patch.reset(); };
  const submit = (body: Record<string, unknown>) => {
    if (editing === "new") create.mutate({ body: { ...defaults, ...body } }, { onSuccess: close });
    else patch.mutate({ id: editing.id, body }, { onSuccess: close });
  };
  const mut = editing === "new" ? create : patch;

  return (
    <>
      <div className="mb-4 flex justify-end">
        {canEdit && <Button onClick={() => setEditing("new")}><Plus className="size-4" aria-hidden />Add {noun}</Button>}
      </div>
      {q.isLoading ? <ListSkeleton /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data?.items.length ? (
        <EmptyState icon={icon} title={`No ${noun}s yet`} body={emptyBody} action={canEdit ? <Button onClick={() => setEditing("new")}><Plus className="size-4" />Add {noun}</Button> : undefined} />
      ) : (
        <>
          <ul className="space-y-3">
            {q.data.items.map((it) => (
              <li key={it.id}>
                <Card className="flex items-start justify-between gap-3 p-4">
                  <div className="min-w-0 flex-1">{render(it)}</div>
                  <div className="flex shrink-0 gap-1">
                    {canEdit && <button aria-label={`Edit ${noun}`} onClick={() => setEditing(it)} className="grid size-10 place-items-center rounded-lg text-ink-soft hover:bg-teal-50"><Pencil className="size-4" /></button>}
                    {canDelete && <button aria-label={`Delete ${noun}`} onClick={() => setToDelete(it)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
          {q.data.total > q.data.limit && (
            <div className="mt-4 flex items-center justify-between text-sm text-ink-soft">
              <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
              <span>Page {page} of {Math.ceil(q.data.total / q.data.limit)}</span>
              <Button variant="secondary" size="sm" disabled={page * q.data.limit >= q.data.total} onClick={() => setPage(page + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
      <FormModal open={editing !== null} onClose={close} title={editing === "new" ? `Add ${noun}` : `Edit ${noun}`} fields={fields}
        initial={editing && editing !== "new" ? editing : undefined} busy={mut.isPending} onSubmit={submit}
        error={mut.error ? errorText(mut.error) : undefined} fieldErrors={errs(mut)} />
      <ConfirmDialog open={!!toDelete} title={`Delete this ${noun}?`} body="This cannot be undone." busy={del.isPending}
        onClose={() => setToDelete(null)} onConfirm={() => del.mutate({ id: toDelete.id }, { onSuccess: () => setToDelete(null) })} />
    </>
  );
}
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);
