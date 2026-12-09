"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, KeyRound, Pencil, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { FormModal, type FieldDef } from "@/components/crud";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, fmtDate, Input, ListSkeleton, Modal, Notice, PageHeader, Select, useToast } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import { useMembers, type Member } from "@/lib/hooks";

const REL = ["spouse", "father", "mother", "son", "daughter", "brother", "sister", "grandfather", "grandmother", "grandson", "granddaughter", "other"];
const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const BASE: FieldDef[] = [
  { name: "fullName", label: "Full name", required: true },
  { name: "dateOfBirth", label: "Date of birth", type: "date", half: true },
  { name: "sex", label: "Sex", type: "select", half: true, options: [{ value: "unspecified", label: "Prefer not to say" }, { value: "female", label: "Female" }, { value: "male", label: "Male" }, { value: "other", label: "Other" }] },
  { name: "bloodGroup", label: "Blood group", type: "select", half: true, options: [{ value: "", label: "Unknown" }, ...["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((v) => ({ value: v, label: v }))] },
  { name: "heightCm", label: "Height (cm)", type: "number", half: true, min: 30, max: 250 },
  { name: "notes", label: "Notes", type: "textarea" },
];
const REL_FIELD: FieldDef = { name: "relationship", label: "Relationship to you", type: "select", options: REL.map((v) => ({ value: v, label: cap(v) })) };

interface Caregiver { id: string; email: string; accessLevel: string; status: string; expiresAt: string | null }

function Caregivers({ member }: { member: Member }) {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ["caregivers", member.id], queryFn: () => api<{ caregivers: Caregiver[] }>(`family-members/${member.id}/caregivers`) });
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<Caregiver | null>(null);
  const invite = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ code: string }>(`family-members/${member.id}/caregivers`, { method: "POST", body }),
    onSuccess: (r) => { setCode(r.code); void qc.invalidateQueries({ queryKey: ["caregivers", member.id] }); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`family-members/${member.id}/caregivers/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast("Access removed"); setRevoke(null); void qc.invalidateQueries({ queryKey: ["caregivers", member.id] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="flex items-center justify-between"><p className="text-sm font-medium">Caregivers with access</p><Button size="sm" variant="secondary" onClick={() => { setOpen(true); setCode(null); invite.reset(); }}><UserPlus className="size-4" />Invite</Button></div>
      {q.isLoading ? <ListSkeleton rows={1} /> : q.error ? <p className="mt-2 text-sm text-danger">{errorText(q.error)}</p> : !q.data?.caregivers.length ? <p className="mt-2 text-sm text-ink-soft">Nobody else can see {member.fullName}’s information.</p> : (
        <ul className="mt-2 space-y-2">{q.data.caregivers.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper p-3 text-sm">
            <div><p className="font-medium">{c.email}</p><p className="text-xs text-muted">{c.accessLevel} · {c.status === "pending" ? "invite not yet accepted" : "active"}{c.expiresAt ? ` · until ${fmtDate(c.expiresAt)}` : ""}</p></div>
            <Button size="sm" variant="ghost" className="text-danger" onClick={() => setRevoke(c)}>Remove</Button>
          </li>
        ))}</ul>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={`Invite a caregiver for ${member.fullName}`}>
        {code ? (
          <div className="space-y-4">
            <Notice tone="ok" title="Invite created">Share this code with them privately (message or in person). They sign in with the invited email and enter it under <strong>Family → Accept an invite</strong>.</Notice>
            <p className="rounded-xl bg-teal-50 py-4 text-center font-mono text-3xl font-semibold tracking-[0.3em] text-teal-800">{code}</p>
            <p className="text-xs text-muted">This code is shown once and works once.</p>
            <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => { void navigator.clipboard?.writeText(code); toast("Code copied"); }}><Copy className="size-4" />Copy</Button><Button onClick={() => setOpen(false)}>Done</Button></div>
          </div>
        ) : (
          <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const exp = String(f.get("expiresAt") ?? ""); invite.mutate({ email: f.get("email"), accessLevel: f.get("accessLevel"), ...(exp ? { expiresAt: new Date(exp + "T23:59:59").toISOString() } : {}) }); }}>
            {invite.error && <Notice tone="danger">{errorText(invite.error)}</Notice>}
            <Input label="Their email" name="email" type="email" required error={invite.error instanceof ApiError ? invite.error.details?.email?.[0] : undefined} />
            <Select label="What can they do?" name="accessLevel" options={[{ value: "viewer", label: "Viewer — can see information" }, { value: "editor", label: "Editor — can add and change information" }, { value: "manager", label: "Manager — can also delete information" }]} />
            <Input label="Access ends on (optional)" name="expiresAt" type="date" min={new Date().toISOString().slice(0, 10)} hint="Leave empty for no end date." />
            <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" loading={invite.isPending}>Create invite</Button></div>
          </form>
        )}
      </Modal>
      <ConfirmDialog open={!!revoke} title="Remove access?" body={`${revoke?.email ?? "This person"} will immediately lose access to ${member.fullName}’s information.`} confirmLabel="Remove access" busy={remove.isPending} onClose={() => setRevoke(null)} onConfirm={() => remove.mutate(revoke!.id)} />
    </div>
  );
}

export default function Family() {
  const { members, loading, error, reload, current, setCurrentId } = useMembers();
  const qc = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<Member | "new" | null>(null);
  const [toDelete, setToDelete] = useState<Member | null>(null);
  const [accept, setAccept] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["family-members"] });
  const save = useMutation({
    mutationFn: (v: { id?: string; body: Record<string, unknown> }) => api(v.id ? `family-members/${v.id}` : "family-members", { method: v.id ? "PATCH" : "POST", body: v.body }),
    onSuccess: async () => { await refresh(); toast("Saved"); setEditing(null); },
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`family-members/${id}`, { method: "DELETE" }),
    onSuccess: async () => { await refresh(); toast("Family member removed"); setToDelete(null); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  const join = useMutation({
    mutationFn: (code: string) => api<{ memberId: string }>("caregiver-invites/accept", { method: "POST", body: { code } }),
    onSuccess: async (r) => { await refresh(); setCurrentId(r.memberId); toast("You now have access"); setAccept(false); },
  });

  const fields = editing && editing !== "new" ? (editing.relationship === "self" ? BASE : [REL_FIELD, ...BASE]) : [REL_FIELD, ...BASE];
  const clean = (b: Record<string, unknown>) => ({ ...b, ...(b.bloodGroup === "" ? { bloodGroup: editing === "new" ? undefined : null } : {}) });

  return (
    <>
      <PageHeader title="Family & caregivers" subtitle="Everyone you care for, and who can help you care for them."
        actions={<><Button variant="secondary" onClick={() => { setAccept(true); join.reset(); }}><KeyRound className="size-4" />Accept an invite</Button><Button onClick={() => { setEditing("new"); save.reset(); }}><Plus className="size-4" />Add member</Button></>} />
      {loading ? <ListSkeleton /> : error ? <ErrorState message={error} onRetry={reload} /> : !members.length ? <EmptyState icon={<Users className="size-6" />} title="No profiles" /> : (
        <ul className="space-y-4">{members.map((m) => (
          <li key={m.id}><Card className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid size-12 place-items-center rounded-full bg-teal-100 font-display text-xl font-semibold text-teal-800">{m.fullName[0]}</div>
                <div>
                  <p className="font-semibold">{m.fullName} {current?.id === m.id && <Badge tone="teal">Selected</Badge>}</p>
                  <p className="text-sm text-ink-soft">{m.relationship === "self" ? "You" : cap(m.relationship)}{m.dateOfBirth ? ` · born ${fmtDate(m.dateOfBirth)}` : ""}{m.bloodGroup ? ` · ${m.bloodGroup}` : ""}{m.heightCm ? ` · ${m.heightCm} cm` : ""}</p>
                  {!m.isOwner && <Badge tone="info">Shared with you · {m.accessLevel}</Badge>}
                </div>
              </div>
              <div className="flex shrink-0 gap-1">
                {current?.id !== m.id && <Button size="sm" variant="secondary" onClick={() => setCurrentId(m.id)}><Check className="size-4" />Select</Button>}
                {m.accessLevel !== "viewer" && <button aria-label={`Edit ${m.fullName}`} onClick={() => { setEditing(m); save.reset(); }} className="grid size-10 place-items-center rounded-lg text-ink-soft hover:bg-teal-50"><Pencil className="size-4" /></button>}
                {m.isOwner && m.relationship !== "self" && <button aria-label={`Remove ${m.fullName}`} onClick={() => setToDelete(m)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
              </div>
            </div>
            {m.isOwner && <Caregivers member={m} />}
          </Card></li>
        ))}</ul>
      )}

      <FormModal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Add family member" : "Edit profile"} fields={fields} busy={save.isPending}
        initial={editing && editing !== "new" ? { ...editing, bloodGroup: editing.bloodGroup ?? "" } : { relationship: "mother" }}
        error={save.error ? errorText(save.error) : undefined} fieldErrors={save.error instanceof ApiError ? save.error.details : undefined}
        onSubmit={(b) => save.mutate({ id: editing && editing !== "new" ? editing.id : undefined, body: clean(b) })} />
      <ConfirmDialog open={!!toDelete} title={`Remove ${toDelete?.fullName ?? "this person"}?`} body="All of their records, medicines, readings and history will be permanently deleted." confirmLabel="Remove permanently" busy={del.isPending} onClose={() => setToDelete(null)} onConfirm={() => del.mutate(toDelete!.id)} />
      <Modal open={accept} onClose={() => setAccept(false)} title="Accept a caregiver invite">
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); join.mutate(String(new FormData(e.currentTarget).get("code") ?? "").trim()); }}>
          {join.error && <Notice tone="danger">{errorText(join.error)}</Notice>}
          <p className="text-sm text-ink-soft">Enter the code the family member gave you. You must be signed in with the email address they invited.</p>
          <Input label="Invite code" name="code" autoCapitalize="characters" autoComplete="off" required className="font-mono uppercase tracking-widest" />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setAccept(false)}>Cancel</Button><Button type="submit" loading={join.isPending}>Accept</Button></div>
        </form>
      </Modal>
    </>
  );
}
