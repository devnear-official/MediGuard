"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, FileText, HeartPulse, Pill, Plus, QrCode, ScanLine, Users, Wallet } from "lucide-react";
import { Suspense } from "react";
import { DoseList } from "@/components/doses";
import { Badge, Card, DISCLAIMER, EmptyState, ErrorState, fmtDate, ListSkeleton, Notice, PageHeader, Skeleton } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import { useMembers } from "@/lib/hooks";

interface Dashboard {
  family: { id: string; fullName: string; relationship: string; activeMedicines: number }[];
  upcomingAppointments: { id: string; doctorName: string; scheduledAt: string; reason?: string; memberName?: string; facilityName?: string }[];
  recentRecords: { id: string; title: string; recordType: string; recordDate: string; memberName?: string; memberId: string }[];
  refillAlerts: { medicationId: string; name: string; daysRemaining: number | null; memberName?: string }[];
}

const QUICK = [
  { href: "/app/scan", label: "Scan prescription", icon: ScanLine },
  { href: "/app/records?new=1", label: "Add record", icon: FileText },
  { href: "/app/medicines?new=1", label: "Add medicine", icon: Pill },
  { href: "/app/appointments", label: "Appointment", icon: CalendarDays },
  { href: "/app/health", label: "Log reading", icon: HeartPulse },
  { href: "/app/expenses", label: "Add expense", icon: Wallet },
  { href: "/app/emergency", label: "Emergency ID", icon: QrCode },
];

function Welcome() {
  const welcome = useSearchParams().get("welcome");
  if (!welcome) return null;
  return (
    <div className="mb-6"><Notice tone="ok" title="Welcome to MediBox!">Your profile is ready. Start by adding a family member, a medicine, or your first record.</Notice></div>
  );
}

export default function Home() {
  const { current } = useMembers();
  const d = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dashboard>("dashboard") });
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <>
      <Suspense><Welcome /></Suspense>
      <PageHeader title={`${greet}${current ? `, ${current.fullName.split(" ")[0]}` : ""}`} subtitle={current ? `Here’s what’s happening for ${current.fullName}.` : undefined} />

      <section aria-label="Quick actions" className="mb-8 grid grid-cols-3 gap-3 sm:grid-cols-7">
        {QUICK.map((q) => (
          <Link key={q.href} href={q.href} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-line bg-white p-3 text-center text-xs font-medium text-ink-soft shadow-card transition hover:-translate-y-0.5 hover:border-teal-200 hover:text-teal-800">
            <span className="grid size-10 place-items-center rounded-xl bg-teal-50 text-teal-600"><q.icon className="size-5" aria-hidden /></span>{q.label}
          </Link>
        ))}
      </section>

      <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="today">
          <div className="mb-3 flex items-center justify-between"><h2 id="today" className="font-display text-xl font-semibold text-teal-900">Today’s medicines</h2><Link href="/app/medicines" className="text-sm font-medium text-teal-700 hover:underline">All medicines</Link></div>
          <DoseList compact />
        </section>

        <div className="space-y-8">
          {d.error ? <ErrorState message={errorText(d.error)} onRetry={() => void d.refetch()} /> : (
            <>
              {(d.data?.refillAlerts.length ?? 0) > 0 && (
                <section aria-labelledby="refill"><h2 id="refill" className="mb-3 font-display text-xl font-semibold text-teal-900">Running low</h2>
                  <ul className="space-y-2">{d.data!.refillAlerts.map((a) => (
                    <li key={a.medicationId}><Card className="flex items-center justify-between gap-3 border-warn/30 bg-warn-bg p-3.5">
                      <div className="flex items-center gap-3"><AlertTriangle className="size-5 text-warn" aria-hidden /><div><p className="text-sm font-medium">{a.name}</p><p className="text-xs text-ink-soft">{a.memberName}</p></div></div>
                      <Badge tone="warn">{a.daysRemaining === 0 ? "Out of stock" : `${a.daysRemaining} day${a.daysRemaining === 1 ? "" : "s"} left`}</Badge>
                    </Card></li>
                  ))}</ul></section>
              )}

              <section aria-labelledby="appts">
                <div className="mb-3 flex items-center justify-between"><h2 id="appts" className="font-display text-xl font-semibold text-teal-900">Upcoming appointments</h2><Link href="/app/appointments" className="text-sm font-medium text-teal-700 hover:underline">See all</Link></div>
                {d.isLoading ? <ListSkeleton rows={2} /> : !d.data?.upcomingAppointments.length ? (
                  <EmptyState icon={<CalendarDays className="size-6" />} title="Nothing scheduled" body="Appointments you add will show up here." action={<Link href="/app/appointments" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-teal-600 px-4 text-sm font-medium text-white"><Plus className="size-4" />Add appointment</Link>} />
                ) : (
                  <ul className="space-y-2">{d.data.upcomingAppointments.map((a) => (
                    <li key={a.id}><Card className="p-3.5"><p className="text-sm font-medium">{a.doctorName}</p><p className="text-xs text-muted">{fmtDate(a.scheduledAt, true)}{a.memberName ? ` · ${a.memberName}` : ""}</p></Card></li>
                  ))}</ul>
                )}
              </section>

              <section aria-labelledby="recent">
                <div className="mb-3 flex items-center justify-between"><h2 id="recent" className="font-display text-xl font-semibold text-teal-900">Recent records</h2><Link href="/app/records" className="text-sm font-medium text-teal-700 hover:underline">See all</Link></div>
                {d.isLoading ? <ListSkeleton rows={2} /> : !d.data?.recentRecords.length ? (
                  <EmptyState icon={<FileText className="size-6" />} title="No records yet" body="Upload a prescription or report to get started." />
                ) : (
                  <ul className="space-y-2">{d.data.recentRecords.map((r) => (
                    <li key={r.id}><Link href={`/app/records/${r.id}?m=${r.memberId}`}><Card className="p-3.5 transition hover:border-teal-200"><p className="text-sm font-medium">{r.title}</p><p className="text-xs text-muted">{r.recordType.replace("_", " ")} · {fmtDate(r.recordDate)}{r.memberName ? ` · ${r.memberName}` : ""}</p></Card></Link></li>
                  ))}</ul>
                )}
              </section>
            </>
          )}
        </div>
      </div>

      <section aria-labelledby="family" className="mt-10">
        <div className="mb-3 flex items-center justify-between"><h2 id="family" className="font-display text-xl font-semibold text-teal-900">Family overview</h2><Link href="/app/family" className="text-sm font-medium text-teal-700 hover:underline">Manage</Link></div>
        {d.isLoading ? <Skeleton className="h-20" /> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.data?.family.map((m) => (
            <Card key={m.id} className="flex items-center gap-3 p-4">
              <div className="grid size-11 place-items-center rounded-full bg-teal-100 font-display text-lg font-semibold text-teal-800">{m.fullName[0]}</div>
              <div><p className="font-medium">{m.fullName}</p><p className="text-xs text-muted capitalize">{m.relationship === "self" ? "You" : m.relationship} · {m.activeMedicines} active medicine{m.activeMedicines === 1 ? "" : "s"}</p></div>
            </Card>
          ))}
            <Link href="/app/family" className="flex min-h-[76px] items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm font-medium text-teal-700 hover:bg-teal-50"><Users className="size-4" aria-hidden />Add family member</Link>
          </div>
        )}
      </section>
      <p className="mt-10 text-xs text-muted">{DISCLAIMER}</p>
    </>
  );
}
