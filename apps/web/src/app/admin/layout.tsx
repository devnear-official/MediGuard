"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Building2, ClipboardList, LayoutDashboard, LogOut, Settings, ShieldCheck, Users, UserCog } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { cn, ErrorState, ListSkeleton, Notice, ToastProvider } from "@/components/ui";
import { ApiError, api, authPost, errorText } from "@/lib/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";

export interface AdminMe { user: { id: string; email: string; fullName: string; roles: string[] }; assignedOrganizations: number }

const NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/organizations", label: "Organizations", icon: Building2 },
  { href: "/admin/admins", label: "Admins", icon: UserCog, superOnly: true },
  { href: "/admin/users", label: "Users", icon: Users, superOnly: true },
  { href: "/admin/audit", label: "Audit log", icon: ClipboardList, superOnly: true },
  { href: "/admin/settings", label: "System settings", icon: Settings, superOnly: true },
];

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const me = useQuery({ queryKey: ["admin-me"], queryFn: () => api<AdminMe>("admin/me"), retry: false });
  const isSuper = me.data?.user.roles.includes("super_admin");
  const nav = NAV.filter((n) => !n.superOnly || isSuper);

  if (me.isLoading) return <div className="mx-auto max-w-3xl p-8"><ListSkeleton rows={3} /></div>;
  if (me.error instanceof ApiError && me.error.status === 403)
    return <div className="mx-auto max-w-xl p-8"><Notice tone="danger" title="No access">This area is for MediBox staff. <Link href="/app" className="underline">Go to the app</Link></Notice></div>;
  if (me.error || !me.data) return <div className="mx-auto max-w-xl p-8"><ErrorState message={errorText(me.error)} onRetry={() => void me.refetch()} /></div>;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="border-b border-line bg-teal-900 p-4 text-white lg:sticky lg:top-0 lg:h-screen lg:border-0">
        <div className="mb-4 flex items-center justify-between lg:mb-8"><span className="inline-flex items-center gap-2 font-display text-xl font-semibold"><ShieldCheck className="size-5 text-amber-accent" aria-hidden />MediBox Admin</span></div>
        <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
          {nav.map((n) => {
            const active = n.exact ? path === n.href : path.startsWith(n.href);
            return <Link key={n.href} href={n.href} aria-current={active ? "page" : undefined} className={cn("flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-medium", active ? "bg-white text-teal-900" : "text-teal-100 hover:bg-white/10")}><n.icon className="size-[18px]" aria-hidden />{n.label}</Link>;
          })}
        </nav>
        <div className="mt-4 border-t border-white/10 pt-4 text-sm lg:absolute lg:bottom-4 lg:left-4 lg:right-4 lg:mt-0">
          <p className="truncate font-medium">{me.data.user.fullName}</p>
          <p className="truncate text-xs text-teal-200">{me.data.user.email} · {isSuper ? "Super Admin" : "Admin"}</p>
          <button onClick={async () => { await authPost("logout").catch(() => undefined); window.location.assign("/login"); }} className="mt-2 inline-flex min-h-10 items-center gap-2 text-teal-100 hover:text-white"><LogOut className="size-4" />Sign out</button>
        </div>
      </aside>
      <main id="main" className="min-w-0 px-4 py-8 sm:px-8"><div className="mx-auto max-w-5xl">{children}</div></main>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } }));
  return <QueryClientProvider client={client}><ToastProvider><Shell>{children}</Shell></ToastProvider></QueryClientProvider>;
}
