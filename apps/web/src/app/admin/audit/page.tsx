"use client";

import { useQuery } from "@tanstack/react-query";
import { ClipboardList } from "lucide-react";
import { useState } from "react";
import { Button, EmptyState, ErrorState, fmtDate, ListSkeleton, PageHeader, Select } from "@/components/ui";
import { api, errorText } from "@/lib/api";

export default function Audit() {
  const [action, setAction] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({ queryKey: ["admin-audit", action, page], queryFn: () => api<{ items: any[]; total: number; limit: number }>(`admin/audit?page=${page}${action ? `&action=${action}` : ""}`) });
  return (
    <>
      <PageHeader title="Audit log" subtitle="Who did what, and when. Entries record actions and ids only — never health content." />
      <div className="mb-4 w-56"><Select label="" aria-label="Filter" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} options={[{ value: "", label: "All actions" }, { value: "admin", label: "Admin management" }, { value: "org", label: "Organizations" }, { value: "user", label: "User status" }, { value: "settings", label: "Settings" }, { value: "scan", label: "Prescription scans" }, { value: "caregiver", label: "Caregivers" }, { value: "emergency", label: "Emergency ID" }]} /></div>
      {q.isLoading ? <ListSkeleton rows={6} /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data?.items.length ? <EmptyState icon={<ClipboardList className="size-6" />} title="No entries" /> : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-line bg-white"><table className="w-full min-w-[640px] text-left text-sm"><caption className="sr-only">Audit log</caption>
            <thead><tr className="border-b border-line text-xs text-muted"><th className="p-3 font-medium">When</th><th className="p-3 font-medium">Who</th><th className="p-3 font-medium">Action</th><th className="p-3 font-medium">Target</th></tr></thead>
            <tbody>{q.data.items.map((i) => <tr key={i.id} className="border-b border-line/60 last:border-0"><td className="whitespace-nowrap p-3 text-ink-soft">{fmtDate(i.at, true)}</td><td className="p-3">{i.actor}</td><td className="p-3 font-mono text-xs">{i.action}</td><td className="p-3 text-xs text-muted">{i.entity}{i.entityId ? ` · ${i.entityId.slice(-6)}` : ""}</td></tr>)}</tbody></table></div>
          <div className="mt-4 flex items-center justify-between text-sm"><Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Newer</Button><span>Page {page} of {Math.max(1, Math.ceil(q.data.total / q.data.limit))}</span><Button size="sm" variant="secondary" disabled={page * q.data.limit >= q.data.total} onClick={() => setPage(page + 1)}>Older</Button></div>
        </>
      )}
    </>
  );
}
