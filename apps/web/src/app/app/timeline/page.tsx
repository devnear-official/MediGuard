"use client";

import Link from "next/link";
import { CalendarDays, Clock, FileText, FlaskConical, HeartPulse, Pill, Stethoscope } from "lucide-react";
import { Badge, EmptyState, ErrorState, fmtDate, ListSkeleton, PageHeader } from "@/components/ui";
import { errorText } from "@/lib/api";
import { useMemberQuery, useMembers } from "@/lib/hooks";

const ICON = { record: FileText, visit: Stethoscope, appointment: CalendarDays, lab: FlaskConical, prescription: Pill, condition: HeartPulse } as const;
const HREF: Record<string, (id: string) => string> = { record: (id) => `/app/records/${id}`, lab: () => "/app/labs", appointment: () => "/app/appointments", visit: () => "/app/medical", condition: () => "/app/medical", prescription: () => "/app/records" };

export default function Timeline() {
  const { current } = useMembers();
  const q = useMemberQuery<{ events: { type: keyof typeof ICON; id: string; title: string; sub: string | null; at: string }[] }>("timeline");
  return (
    <>
      <PageHeader title="Health timeline" subtitle={current ? `Everything in ${current.fullName}’s history, newest first.` : undefined} />
      {q.isLoading ? <ListSkeleton rows={5} /> : q.error ? <ErrorState message={errorText(q.error)} onRetry={() => void q.refetch()} /> : !q.data?.events.length ? (
        <EmptyState icon={<Clock className="size-6" />} title="Your timeline is empty" body="Records, visits, lab reports, appointments and conditions appear here automatically." />
      ) : (
        <ol className="relative ml-4 space-y-5 border-l-2 border-teal-100 pl-6">
          {q.data.events.map((e) => {
            const Icon = ICON[e.type] ?? FileText;
            return (
              <li key={`${e.type}-${e.id}`} className="relative">
                <span className="absolute -left-[41px] top-1 grid size-8 place-items-center rounded-full border-2 border-teal-100 bg-white text-teal-600"><Icon className="size-4" aria-hidden /></span>
                <Link href={HREF[e.type]?.(e.id) ?? "/app"} className="block rounded-xl p-2 transition hover:bg-white">
                  <p className="text-xs text-muted">{fmtDate(e.at)}</p>
                  <p className="font-medium">{e.title}</p>
                  {e.sub && <Badge>{e.sub.replace("_", " ")}</Badge>}
                </Link>
              </li>
            );
          })}
        </ol>
      )}
    </>
  );
}
