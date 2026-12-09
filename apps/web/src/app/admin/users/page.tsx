"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, ErrorState, fmtDate, ListSkeleton, Notice, PageHeader, SearchBox, useToast } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { Users } from "lucide-react";

export default function UsersPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
  const list = useQuery({ queryKey: ["admin-users", dq, page], queryFn: () => api<{ items: any[]; total: number; limit: number }>(`admin/users?page=${page}&q=${encodeURIComponent(dq)}`) });
  const set = useMutation({
    mutationFn: (v: { id: string; status: string }) => api(`admin/users/${v.id}/status`, { method: "PATCH", body: { status: v.status } }),
    onSuccess: () => { toast("Updated"); void qc.invalidateQueries({ queryKey: ["admin-users"] }); },
    onError: (e) => toast(errorText(e), "danger"),
  });
  return (
    <>
      <PageHeader title="Users" subtitle="Registered accounts. You can suspend access; you cannot see anyone’s health information." />
      <div className="mb-4"><Notice tone="info">Suspending a user signs them out everywhere and blocks sign-in until reactivated. Their data is not deleted.</Notice></div>
      <div className="mb-4"><SearchBox placeholder="Search by email prefix…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {list.isLoading ? <ListSkeleton /> : list.error ? <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} /> : !list.data?.items.length ? <EmptyState icon={<Users className="size-6" />} title="No users found" /> : (
        <>
          <ul className="space-y-2.5">{list.data.items.map((u) => (
            <li key={u.id}><Card className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="font-medium">{u.fullName || "(no name)"}</p><p className="text-sm text-ink-soft">{u.email} · joined {fmtDate(u.createdAt)}</p></div>
              <div className="flex items-center gap-2"><Badge tone={u.status === "active" ? "ok" : "danger"}>{u.status}</Badge><Button size="sm" variant="secondary" loading={set.isPending && set.variables?.id === u.id} onClick={() => set.mutate({ id: u.id, status: u.status === "active" ? "suspended" : "active" })}>{u.status === "active" ? "Suspend" : "Reactivate"}</Button></div></Card></li>
          ))}</ul>
          {list.data.total > list.data.limit && <div className="mt-4 flex items-center justify-between text-sm"><Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {Math.ceil(list.data.total / list.data.limit)}</span><Button size="sm" variant="secondary" disabled={page * list.data.limit >= list.data.total} onClick={() => setPage(page + 1)}>Next</Button></div>}
        </>
      )}
    </>
  );
}
