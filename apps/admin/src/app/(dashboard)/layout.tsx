import { roleCan, type AdminCapability } from "@medibox/shared";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const NAV: { href: string; label: string; cap?: AdminCapability }[] = [
  { href: "/", label: "Dashboard", cap: "viewAnalytics" },
  { href: "/users", label: "Users", cap: "viewUsers" },
  { href: "/content", label: "Health articles", cap: "manageContent" },
  { href: "/content?status=in_review", label: "Medical review", cap: "reviewContent" },
  { href: "/directory/hospitals", label: "Hospitals", cap: "manageDirectory" },
  { href: "/directory/pharmacies", label: "Pharmacies", cap: "manageDirectory" },
  { href: "/medicines", label: "Medicine catalogue", cap: "manageMedicineCatalog" },
  { href: "/moderation", label: "Blood donor moderation", cap: "moderateDonors" },
  { href: "/complaints", label: "Complaints", cap: "handleComplaints" },
  { href: "/ai", label: "AI usage", cap: "viewAiUsage" },
  { href: "/audit", label: "Audit log", cap: "viewAuditLogs" },
];

async function signOut() {
  "use server";
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const staff = await getStaff();
  const nav = NAV.filter((n) => !n.cap || roleCan(staff.roles, n.cap));
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-line bg-white md:flex">
        <div className="border-b border-line px-5 py-5">
          <p className="text-lg font-bold text-brand-700">MediBox</p>
          <p className="text-xs text-ink-500">Administration</p>
        </div>
        <nav className="flex-1 space-y-0.5 p-3" aria-label="Main">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-700 hover:bg-brand-50 hover:text-brand-700">
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-line p-4 text-xs">
          <p className="truncate font-medium">{staff.email}</p>
          <p className="mb-2 text-ink-500">{staff.roles.join(", ").replaceAll("_", " ")}</p>
          <form action={signOut}><button className="font-semibold text-red-700 hover:underline">Sign out</button></form>
        </div>
      </aside>
      <div className="flex-1">
        <header className="flex items-center justify-between border-b border-line bg-white px-4 py-3 md:hidden">
          <span className="font-bold text-brand-700">MediBox Admin</span>
          <details className="relative">
            <summary className="cursor-pointer rounded-lg border border-line px-3 py-1 text-sm">Menu</summary>
            <nav className="absolute right-0 z-10 mt-2 w-56 rounded-xl border border-line bg-white p-2 shadow-lg">
              {nav.map((n) => <Link key={n.href} href={n.href} className="block rounded-lg px-3 py-2 text-sm hover:bg-brand-50">{n.label}</Link>)}
            </nav>
          </details>
        </header>
        <main className="mx-auto max-w-6xl p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
