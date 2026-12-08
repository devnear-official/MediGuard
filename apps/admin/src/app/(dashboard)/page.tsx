import { roleCan } from "@medibox/shared";
import { Card, PageHeader, Stat } from "@/components/ui";
import { getStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

interface Stats {
  users_total: number; users_new_7d: number; users_suspended: number; family_members_total: number; records_total: number;
  active_medications: number; donors_available: number; blood_requests_open: number; complaints_open: number;
  articles_published: number; articles_in_review: number; ai_calls_24h: number; ai_errors_24h: number;
  signups_by_day: { day: string; count: number }[]; ai_by_feature: Record<string, number>;
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const staff = await getStaff();
  if (!roleCan(staff.roles, "viewAnalytics")) {
    return (
      <>
        <PageHeader title="Welcome" description="Use the menu to open the tools for your role." />
        {error === "forbidden" ? <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Your role cannot open that page.</p> : null}
      </>
    );
  }
  const supabase = await createClient();
  const { data } = await supabase.rpc("admin_dashboard_stats");
  const s = data as unknown as Stats | null;
  if (!s) return <PageHeader title="Dashboard" description="Statistics are unavailable." />;
  const max = Math.max(1, ...s.signups_by_day.map((d) => d.count));

  return (
    <>
      <PageHeader title="Dashboard" description="Aggregate figures only — no individual medical data is shown to staff." />
      {error === "forbidden" ? <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Your role cannot open that page.</p> : null}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Users" value={s.users_total} />
        <Stat label="New (7 days)" value={s.users_new_7d} tone="teal" />
        <Stat label="Family profiles" value={s.family_members_total} />
        <Stat label="Records stored" value={s.records_total} />
        <Stat label="Active medicines" value={s.active_medications} tone="teal" />
        <Stat label="Available donors" value={s.donors_available} tone="red" />
        <Stat label="Open blood requests" value={s.blood_requests_open} tone="red" />
        <Stat label="Open complaints" value={s.complaints_open} tone="amber" />
        <Stat label="Articles published" value={s.articles_published} />
        <Stat label="Awaiting review" value={s.articles_in_review} tone="amber" />
        <Stat label="AI calls (24h)" value={s.ai_calls_24h} tone="teal" />
        <Stat label="AI errors (24h)" value={s.ai_errors_24h} tone={s.ai_errors_24h ? "red" : "teal"} />
      </div>
      <Card className="mt-6">
        <h2 className="mb-4 font-semibold">Sign-ups, last 30 days</h2>
        {s.signups_by_day.length ? (
          <div className="flex h-40 items-end gap-1" role="img" aria-label="Daily sign-ups bar chart">
            {s.signups_by_day.map((d) => (
              <div key={d.day} className="flex-1 rounded-t bg-brand-500" style={{ height: `${(d.count / max) * 100}%` }} title={`${d.day}: ${d.count}`} />
            ))}
          </div>
        ) : <p className="text-sm text-ink-500">No sign-ups in this period.</p>}
      </Card>
      <Card className="mt-6">
        <h2 className="mb-3 font-semibold">AI calls by feature (30 days)</h2>
        <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-3">
          {Object.entries(s.ai_by_feature).map(([k, v]) => <li key={k} className="flex justify-between rounded-lg bg-surface px-3 py-2"><span>{k.replaceAll("_", " ")}</span><strong>{v}</strong></li>)}
          {!Object.keys(s.ai_by_feature).length ? <li className="text-ink-500">No AI usage yet.</li> : null}
        </ul>
      </Card>
    </>
  );
}
