"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormModal, type FieldDef } from "@/components/crud";
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, ListSkeleton, PageHeader, SearchBox, Select, useToast } from "@/components/ui";
import { ApiError, api, errorText } from "@/lib/api";
import type { AdminMe } from "../layout";

const ORG_TYPES = [["hospital", "Hospital"], ["clinic", "Clinic"], ["pharmacy", "Pharmacy"], ["blood_bank", "Blood bank"], ["diagnostic_center", "Diagnostic center"], ["ambulance", "Ambulance"], ["other", "Other"]];

export default function Organizations() {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useQuery({ queryKey: ["admin-me"], queryFn: () => api<AdminMe>("admin/me") });
  const isSuper = !!me.data?.user.roles.includes("super_admin");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<any | "new" | null>(null);
  const [toDelete, setToDelete] = useState<any>(null);
  const list = useQuery({ queryKey: ["admin-orgs", type, q], queryFn: () => api<{ items: any[]; total: number }>(`admin/organizations?limit=100${type ? `&type=${type}` : ""}${q ? `&q=${encodeURIComponent(q)}` : ""}`) });

  const fields: FieldDef[] = [
    { name: "name", label: "Name", required: true },
    ...(isSuper ? [{ name: "type", label: "Type", type: "select" as const, half: true, options: ORG_TYPES.map(([value, label]) => ({ value: value!, label: label! })) }] : []),
    { name: "district", label: "District", half: true }, { name: "division", label: "Division", half: true },
    { name: "address", label: "Address" }, { name: "phone", label: "Phone", half: true }, { name: "email", label: "Email", half: true }, { name: "website", label: "Website (https://…)" },
    { name: "openingHours", label: "Opening hours", hint: isSuper ? undefined : "Changing hours removes the “verified” mark until the Super Admin re-verifies." },
    { name: "services", label: "Services", type: "lines", hint: "One per line" },
    { name: "lat", label: "Latitude", type: "number", half: true, min: -90, max: 90 }, { name: "lng", label: "Longitude", type: "number", half: true, min: -180, max: 180 },
    { name: "emergency24h", label: "24-hour emergency service", type: "checkbox" },
    ...(isSuper ? [{ name: "hoursVerified", label: "Opening hours verified (shown publicly)", type: "checkbox" as const }, { name: "status", label: "Status", type: "select" as const, half: true, options: [{ value: "active", label: "Active" }, { value: "suspended", label: "Suspended (hidden)" }] }] : []),
  ];
  const save = useMutation({
    mutationFn: (v: { id?: string; body: Record<string, any> }) => {
      const { lat, lng, ...rest } = v.body;
      const body = { ...rest, ...(lat != null && lng != null ? { location: { lat, lng } } : {}) };
      return api(v.id ? `admin/organizations/${v.id}` : "admin/organizations", { method: v.id ? "PATCH" : "POST", body });
    },
    onSuccess: () => { toast("Saved"); setEditing(null); void qc.invalidateQueries({ queryKey: ["admin-orgs"] }); },
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`admin/organizations/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast("Organization deleted"); setToDelete(null); void qc.invalidateQueries({ queryKey: ["admin-orgs"] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  const canEdit = (o: any) => isSuper || o.myPermissions?.includes("edit");

  return (
    <>
      <PageHeader title="Organizations" subtitle={isSuper ? "Hospitals, pharmacies, blood banks and more." : "Organizations assigned to you."} actions={isSuper ? <Button onClick={() => { setEditing("new"); save.reset(); }}><Plus className="size-4" />Add organization</Button> : undefined} />
      <div className="mb-5 flex flex-col gap-3 sm:flex-row"><SearchBox placeholder="Search name or place…" value={q} onChange={(e) => setQ(e.target.value)} /><div className="sm:w-56"><Select label="" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} options={[{ value: "", label: "All types" }, ...ORG_TYPES.map(([value, label]) => ({ value: value!, label: label! }))]} /></div></div>
      {list.isLoading ? <ListSkeleton /> : list.error ? <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} /> : !list.data?.items.length ? (
        <EmptyState icon={<Building2 className="size-6" />} title="No organizations" body={isSuper ? "Add the first hospital, pharmacy or blood bank." : "Nothing has been assigned to you yet. Ask the Super Admin."} />
      ) : (
        <ul className="space-y-3">{list.data.items.map((o) => (
          <li key={o.id}><Card className="flex items-start justify-between gap-3 p-4">
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-medium">{o.name}</p><Badge tone="teal">{o.type.replace("_", " ")}</Badge>{o.status === "suspended" && <Badge tone="danger">suspended</Badge>}{o.emergency24h && <Badge tone="warn">24h emergency</Badge>}{o.openingHours && <Badge tone={o.hoursVerified ? "ok" : "neutral"}>{o.hoursVerified ? "hours verified" : "hours unverified"}</Badge>}</div>
              <p className="mt-0.5 text-sm text-ink-soft">{[o.address, o.district, o.division].filter(Boolean).join(", ") || "No address"}{o.phone ? ` · ${o.phone}` : ""}</p>
              {!isSuper && <p className="mt-0.5 text-xs text-muted">Your access: {o.myPermissions?.join(", ")}</p>}</div>
            <div className="flex shrink-0 gap-1">
              {canEdit(o) && <button aria-label={`Edit ${o.name}`} onClick={() => { setEditing({ ...o, lat: o.location?.lat, lng: o.location?.lng }); save.reset(); }} className="grid size-10 place-items-center rounded-lg text-ink-soft hover:bg-teal-50"><Pencil className="size-4" /></button>}
              {isSuper && <button aria-label={`Delete ${o.name}`} onClick={() => setToDelete(o)} className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-bg"><Trash2 className="size-4" /></button>}
            </div>
          </Card></li>
        ))}</ul>
      )}
      <FormModal open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Add organization" : "Edit organization"} fields={fields}
        initial={editing && editing !== "new" ? editing : { type: "hospital", status: "active" }} busy={save.isPending}
        error={save.error ? errorText(save.error) : undefined} fieldErrors={save.error instanceof ApiError ? save.error.details : undefined}
        onSubmit={(b) => save.mutate({ id: editing && editing !== "new" ? editing.id : undefined, body: b })} />
      <ConfirmDialog open={!!toDelete} title={`Delete ${toDelete?.name ?? ""}?`} body="This removes the organization and its admin assignments. It cannot be undone." busy={del.isPending} onClose={() => setToDelete(null)} onConfirm={() => del.mutate(toDelete.id)} />
    </>
  );
}
