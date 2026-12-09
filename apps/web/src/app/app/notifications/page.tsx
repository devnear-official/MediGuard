"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button, Card, cn, EmptyState, ErrorState, fmtDate, ListSkeleton, PageHeader } from "@/components/ui";
import { api, errorText } from "@/lib/api";

interface N { id: string; title: string; body?: string; type: string; readAt?: string; createdAt: string }

export default function Notifications() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => api<{ items: N[] }>("notifications") });
  const done = () => { void qc.invalidateQueries({ queryKey: ["notifications"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const readAll = useMutation({ mutationFn: () => api("notifications/read-all", { method: "POST" }), onSuccess: done });
  const readOne = useMutation({ mutationFn: (id: string) => api(`notifications/${id}/read`, { method: "POST" }), onSuccess: done });
  const unread = q.data?.items.filter((n) => !n.readAt).length ?? 0;

  return (
    <>
      <PageHeader title="Notifications" subtitle="Updates about your family’s care, like caregivers joining." actions={unread > 0 ? <Button variant="secondary" loading={readAll.isPending} onClick={() => readAll.mutate()}>Mark all as read</Button> : undefined} />
      {q.isLoading ? <ListSkeleton /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data?.items.length ? (
        <EmptyState icon={<Bell className="size-6" />} title="You’re all caught up" body="Notifications will appear here." />
      ) : (
        <ul className="space-y-2.5">{q.data.items.map((n) => (
          <li key={n.id}><Card className={cn("flex items-start justify-between gap-3 p-4", !n.readAt && "border-teal-200 bg-teal-50/50")}>
            <div><p className="font-medium">{n.title}</p>{n.body && <p className="text-sm text-ink-soft">{n.body}</p>}<p className="mt-1 text-xs text-muted">{fmtDate(n.createdAt, true)}</p></div>
            {!n.readAt && <button onClick={() => readOne.mutate(n.id)} className="shrink-0 text-xs font-medium text-teal-700 underline">Mark read</button>}
          </Card></li>
        ))}</ul>
      )}
    </>
  );
}
