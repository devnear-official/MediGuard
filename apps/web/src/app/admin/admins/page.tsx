"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, Trash2, UserCog } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, Input, ListSkeleton, Modal, Notice, PageHeader, useToast } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";

interface Assignment { orgId: string; permissions: ("view" | "edit")[]; name?: string }
interface Admin { id: string; email: string; fullName: string; status: string; mustChangePassword: boolean; assignments: (Assignment & { name: string; type?: string })[] }

/** Choose organizations and, for each, what the admin may do. */
function AssignmentEditor({ value, onChange, orgs }: { value: Assignment[]; onChange: (v: Assignment[]) => void; orgs: { id: string; name: string; type: string }[] }) {
  const get = (id: string) => value.find((a) => a.orgId === id);
  const toggle = (id: string) => onChange(get(id) ? value.filter((a) => a.orgId !== id) : [...value, { orgId: id, permissions: ["view"] }]);
  const setPerm = (id: string, perm: "view" | "edit", on: boolean) =>
    onChange(value.map((a) => (a.orgId === id ? { ...a, permissions: on ? [...new Set<"view" | "edit">([...a.permissions, perm, "view"])] : a.permissions.filter((p) => p !== perm || perm === "view") } : a)));
  if (!orgs.length) return <p className="text-sm text-ink-soft">Create organizations first, then assign them here.</p>;
  return (
    <fieldset className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-medium">Organizations this admin may manage</legend>
      {orgs.map((o) => { const a = get(o.id); return (
        <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-paper">
          <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-teal-600" checked={!!a} onChange={() => toggle(o.id)} />{o.name} <span className="text-xs text-muted">{o.type.replace("_", " ")}</span></label>
          {a && <label className="flex items-center gap-1.5 text-xs text-ink-soft"><input type="checkbox" className="size-4 accent-teal-600" checked={a.permissions.includes("edit")} onChange={(e) => setPerm(o.id, "edit", e.target.checked)} />can edit (otherwise view only)</label>}
        </div>
      ); })}
    </fieldset>
  );
}

export default function Admins() {
  const qc = useQueryClient();
  const toast = useToast();
  const admins = useQuery({ queryKey: ["admin-admins"], queryFn: () => api<{ admins: Admin[] }>("admin/admins") });
  const orgs = useQuery({ queryKey: ["admin-orgs-all"], queryFn: () => api<{ items: { id: string; name: string; type: string }[] }>("admin/organizations?limit=100") });
  const [modal, setModal] = useState<"new" | Admin | null>(null);
  const [assign, setAssign] = useState<Assignment[]>([]);
  const [toDelete, setToDelete] = useState<Admin | null>(null);
  const [resetFor, setResetFor] = useState<Admin | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-admins"] });

  const create = useMutation({
    mutationFn: (b: Record<string, unknown>) => api("admin/admins", { method: "POST", body: { ...b, assignments: assign } }),
    onSuccess: () => { toast("Admin created. Share the temporary password privately — they must change it at first sign-in."); setModal(null); void refresh(); },
  });
  const saveAssign = useMutation({
    mutationFn: (id: string) => api(`admin/admins/${id}/assignments`, { method: "PUT", body: { assignments: assign } }),
    onSuccess: () => { toast("Assignments updated"); setModal(null); void refresh(); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  const patch = useMutation({
    mutationFn: (v: { id: string; body: Record<string, unknown> }) => api(`admin/admins/${v.id}`, { method: "PATCH", body: v.body }),
    onSuccess: () => { toast("Updated"); setResetFor(null); void refresh(); },
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`admin/admins/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast("Admin deleted"); setToDelete(null); void refresh(); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  const open = (a: "new" | Admin) => { setAssign(a === "new" ? [] : a.assignments.map(({ orgId, permissions }) => ({ orgId, permissions }))); setModal(a); create.reset(); };

  return (
    <>
      <PageHeader title="Admins" subtitle="Only you (Super Admin) can create admins and decide which organizations each can manage." actions={<Button onClick={() => open("new")}><Plus className="size-4" />Add admin</Button>} />
      {admins.isLoading ? <ListSkeleton /> : admins.error ? <ErrorState message={errorText(admins.error)} onRetry={() => void admins.refetch()} /> : !admins.data?.admins.length ? (
        <EmptyState icon={<UserCog className="size-6" />} title="No admins yet" body="Add an admin and assign the organizations they will manage." />
      ) : (
        <ul className="space-y-3">{admins.data.admins.map((a) => (
          <li key={a.id}><Card className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{a.fullName}</p><Badge tone={a.status === "active" ? "ok" : "danger"}>{a.status}</Badge>{a.mustChangePassword && <Badge tone="warn">must change password</Badge>}</div><p className="text-sm text-ink-soft">{a.email}</p>
                <p className="mt-1 text-xs text-muted">{a.assignments.length ? a.assignments.map((x) => `${x.name} (${x.permissions.join("+")})`).join(" · ") : "No organizations assigned"}</p></div>
              <div className="flex flex-wrap gap-1">
                <Button size="sm" variant="secondary" onClick={() => open(a)}><Pencil className="size-3.5" />Organizations</Button>
                <Button size="sm" variant="secondary" onClick={() => setResetFor(a)}><KeyRound className="size-3.5" />Reset password</Button>
                <Button size="sm" variant="secondary" onClick={() => patch.mutate({ id: a.id, body: { status: a.status === "active" ? "suspended" : "active" } })}>{a.status === "active" ? "Suspend" : "Reactivate"}</Button>
                <button aria-label={`Delete ${a.email}`} onClick={() => setToDelete(a)} className="grid size-9 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>
              </div>
            </div>
          </Card></li>
        ))}</ul>
      )}

      <Modal open={modal !== null} onClose={() => setModal(null)} title={modal === "new" ? "Add admin" : `Organizations for ${(modal as Admin | null)?.fullName ?? ""}`} wide>
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (modal === "new") { const f = new FormData(e.currentTarget); create.mutate({ fullName: f.get("fullName"), email: f.get("email"), temporaryPassword: f.get("pw") }); } else saveAssign.mutate((modal as Admin).id); }}>
          {(create.error || saveAssign.error) && <Notice tone="danger">{errorText(create.error ?? saveAssign.error)}</Notice>}
          {modal === "new" && <>
            <Input label="Full name" name="fullName" required error={create.error instanceof ApiError ? create.error.details?.fullName?.[0] : undefined} />
            <Input label="Email" name="email" type="email" required error={create.error instanceof ApiError ? create.error.details?.email?.[0] : undefined} />
            <Input label="Temporary password" name="pw" type="text" autoComplete="off" hint="At least 12 characters, letters and numbers. Share it privately; the admin must change it at first sign-in." error={create.error instanceof ApiError ? create.error.details?.temporaryPassword?.[0] : undefined} required />
          </>}
          <AssignmentEditor value={assign} onChange={setAssign} orgs={orgs.data?.items ?? []} />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button type="submit" loading={create.isPending || saveAssign.isPending}>{modal === "new" ? "Create admin" : "Save assignments"}</Button></div>
        </form>
      </Modal>
      <Modal open={!!resetFor} onClose={() => setResetFor(null)} title={`Reset password for ${resetFor?.email ?? ""}`}>
        <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); patch.mutate({ id: resetFor!.id, body: { resetPassword: new FormData(e.currentTarget).get("pw") } }); }}>
          {patch.error && <Notice tone="danger">{errorText(patch.error)}</Notice>}
          <Input label="New temporary password" name="pw" autoComplete="off" hint="Min 12 characters, letters and numbers. All their sessions end; they must change it at next sign-in." required />
          <div className="flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setResetFor(null)}>Cancel</Button><Button type="submit" loading={patch.isPending}>Reset</Button></div>
        </form>
      </Modal>
      <ConfirmDialog open={!!toDelete} title={`Delete ${toDelete?.email ?? "admin"}?`} body="The account and its assignments are permanently deleted." busy={del.isPending} onClose={() => setToDelete(null)} onConfirm={() => del.mutate(toDelete!.id)} />
    </>
  );
}
