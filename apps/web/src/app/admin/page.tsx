"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Building2, FileText, ScanLine, UserCog, Users } from "lucide-react";
import { Card, ErrorState, ListSkeleton, PageHeader } from "@/components/ui";
import { api, errorText } from "@/lib/api";
import type { AdminMe } from "./layout";

export default function AdminHome() {
  const me = useQuery({ queryKey: ["admin-me"], queryFn: () => api<AdminMe>("admin/me") });
  const isSuper = me.data?.user.roles.includes("super_admin");
  const stats = useQuery({ queryKey: ["admin-stats"], queryFn: () => api<any>("admin/stats"), enabled: !!isSuper });

  if (!isSuper) return (
    <>
      <PageHeader title="Overview" subtitle="Organizations you manage." />
      <Card className="p-6"><p className="text-sm text-ink-soft">You manage <strong>{me.data?.assignedOrganizations ?? 0}</strong> organization{me.data?.assignedOrganizations === 1 ? "" : "s"}.</p><Link href="/admin/organizations" className="mt-3 inline-block text-sm font-medium text-teal-700 underline">Open organizations</Link></Card>
    </>
  );
  if (stats.isLoading) return <ListSkeleton rows={4} />;
  if (stats.error) return <ErrorState message={errorText(stats.error)} />;
  const s = stats.data;
  const tiles = [
    { label: "Users", value: s.users, sub: `+${s.newUsers7} this week · +${s.newUsers30} this month`, icon: Users },
    { label: "Family profiles", value: s.familyMembers, icon: Users }, { label: "Medical records", value: s.records, icon: FileText },
    { label: "Admins", value: s.admins, icon: UserCog }, { label: "Active staff (7d)", value: s.activeActors7, icon: UserCog },
    { label: "Organizations", value: Object.values<number>(s.organizationsByType).reduce((a, b) => a + b, 0), sub: Object.entries<number>(s.organizationsByType).map(([k, n]) => `${n} ${k.replace("_", " ")}`).join(" · "), icon: Building2 },
  ];
  return (
    <>
      <PageHeader title="Overview" subtitle="Platform statistics. No individual health data is shown here." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{tiles.map((t) => (
        <Card key={t.label} className="p-5"><div className="flex items-center justify-between"><p className="text-sm text-muted">{t.label}</p><t.icon className="size-4 text-teal-600" aria-hidden /></div><p className="mt-2 font-display text-4xl font-semibold text-teal-900">{t.value}</p>{t.sub && <p className="mt-1 text-xs text-muted">{t.sub}</p>}</Card>
      ))}</div>
      <Card className="mt-6 p-5"><div className="flex items-center gap-2"><ScanLine className="size-4 text-teal-600" aria-hidden /><h2 className="font-semibold">Prescription scans by status</h2></div>
        <p className="mt-2 flex flex-wrap gap-4 text-sm text-ink-soft">{Object.keys(s.scansByStatus).length ? Object.entries<number>(s.scansByStatus).map(([k, n]) => <span key={k}><strong>{n}</strong> {k.replace("_", " ")}</span>) : "No scans yet."}</p></Card>
    </>
  );
}
