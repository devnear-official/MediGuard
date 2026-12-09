"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, Bell, CalendarDays, Clock, FileText, FlaskConical, HeartPulse, House, LogOut, Menu, Pill, QrCode, ScanLine, Settings, Stethoscope, Users, Wallet, X,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Logo } from "./logo";
import { Badge, cn, ErrorState, Skeleton } from "./ui";
import { api, authPost } from "@/lib/api";
import { useMembers } from "@/lib/hooks";

const NAV = [
  { href: "/app", label: "Home", icon: House, exact: true },
  { href: "/app/records", label: "Records", icon: FileText },
  { href: "/app/scan", label: "Prescription scan", icon: ScanLine },
  { href: "/app/medicines", label: "Medicines", icon: Pill },
  { href: "/app/appointments", label: "Appointments", icon: CalendarDays },
  { href: "/app/health", label: "Health tracking", icon: HeartPulse },
  { href: "/app/labs", label: "Lab results", icon: FlaskConical },
  { href: "/app/medical", label: "Medical profile", icon: Stethoscope },
  { href: "/app/expenses", label: "Expenses", icon: Wallet },
  { href: "/app/timeline", label: "Timeline", icon: Clock },
  { href: "/app/emergency", label: "Emergency ID", icon: QrCode },
  { href: "/app/family", label: "Family & caregivers", icon: Users },
];
const MOBILE = [NAV[0]!, NAV[1]!, NAV[2]!, NAV[3]!];

function MemberSwitcher() {
  const { members, current, setCurrentId, loading } = useMembers();
  if (loading) return <Skeleton className="h-11" />;
  if (!current) return null;
  return (
    <div>
      <label htmlFor="member-switch" className="mb-1 block text-xs font-medium text-muted">Viewing health data for</label>
      <select id="member-switch" value={current.id} onChange={(e) => setCurrentId(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm font-medium outline-none focus:border-teal-500 focus:ring-4 focus:ring-teal-100">
        {members.map((m) => <option key={m.id} value={m.id}>{m.fullName}{m.relationship === "self" ? " (me)" : ""}</option>)}
      </select>
      {current.accessLevel !== "owner" && <p className="mt-1.5"><Badge tone="info">Shared with you · {current.accessLevel}</Badge></p>}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const { error, reload } = useMembers();
  const unread = useQuery({ queryKey: ["dashboard"], queryFn: () => api<{ unreadNotifications: number }>("dashboard"), staleTime: 30_000 });
  const active = (n: (typeof NAV)[number]) => (n.exact ? path === n.href : path.startsWith(n.href));

  async function signOut() {
    await authPost("logout").catch(() => undefined);
    window.location.assign("/");
  }

  const links = (
    <nav aria-label="App" className="space-y-0.5">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={active(n) ? "page" : undefined}
          className={cn("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition", active(n) ? "bg-teal-600 text-white" : "text-ink-soft hover:bg-teal-50")}>
          <n.icon className="size-[18px]" aria-hidden />{n.label}
        </Link>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
      {/* desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-screen flex-col gap-5 overflow-y-auto border-r border-line bg-white/70 p-4 lg:flex">
        <Link href="/app" aria-label="MediBox home" className="px-1 pt-1"><Logo /></Link>
        <MemberSwitcher />
        {links}
        <div className="mt-auto space-y-0.5 border-t border-line pt-3">
          <Link href="/app/notifications" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-teal-50">
            <Bell className="size-[18px]" aria-hidden />Notifications
            {!!unread.data?.unreadNotifications && <span className="ml-auto rounded-full bg-danger px-2 text-xs text-white">{unread.data.unreadNotifications}</span>}
          </Link>
          <Link href="/app/settings" className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-teal-50"><Settings className="size-[18px]" aria-hidden />Settings</Link>
          <button onClick={signOut} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-teal-50"><LogOut className="size-[18px]" aria-hidden />Sign out</button>
        </div>
      </aside>

      {/* mobile top bar */}
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-paper/90 px-4 backdrop-blur lg:hidden">
        <Link href="/app" aria-label="MediBox home"><Logo /></Link>
        <div className="flex items-center gap-1">
          <Link href="/app/notifications" aria-label="Notifications" className="relative grid size-11 place-items-center rounded-xl hover:bg-teal-50">
            <Bell className="size-5" />{!!unread.data?.unreadNotifications && <span className="absolute right-2 top-2 size-2 rounded-full bg-danger" />}
          </Link>
          <button onClick={() => setOpen(true)} aria-label="Open menu" className="grid size-11 place-items-center rounded-xl hover:bg-teal-50"><Menu className="size-5" /></button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button aria-label="Close menu" className="absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-0 flex h-full w-[min(20rem,88vw)] flex-col gap-4 overflow-y-auto bg-white p-4 shadow-pop">
            <div className="flex items-center justify-between"><Logo /><button onClick={() => setOpen(false)} aria-label="Close" className="grid size-10 place-items-center rounded-lg hover:bg-teal-50"><X className="size-5" /></button></div>
            <MemberSwitcher />
            {links}
            <div className="mt-auto space-y-0.5 border-t border-line pt-3">
              <Link href="/app/settings" onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-teal-50"><Settings className="size-[18px]" />Settings</Link>
              <button onClick={signOut} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-ink-soft hover:bg-teal-50"><LogOut className="size-[18px]" />Sign out</button>
            </div>
          </div>
        </div>
      )}

      <main id="main" className="min-w-0 px-4 pb-28 pt-6 sm:px-8 lg:pb-12 lg:pt-10">
        <div className="mx-auto max-w-5xl">
          {error ? <ErrorState message={error} onRetry={reload} /> : children}
        </div>
      </main>

      {/* mobile bottom tabs */}
      <nav aria-label="Quick" className="no-print fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {MOBILE.map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n) ? "page" : undefined} className={cn("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", active(n) ? "text-teal-700" : "text-muted")}>
            <n.icon className="size-5" aria-hidden />{n.label.split(" ")[0]}
          </Link>
        ))}
        <button onClick={() => setOpen(true)} className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-muted"><Activity className="size-5" aria-hidden />More</button>
      </nav>
    </div>
  );
}
