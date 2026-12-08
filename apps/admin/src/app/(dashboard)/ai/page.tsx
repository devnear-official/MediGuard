import { Badge, fmtDate, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export default async function AiUsage() {
  await requireCapability("viewAiUsage");
  const supabase = await createClient();
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data } = await supabase.from("ai_usage_logs").select("id, feature, model, status, input_tokens, output_tokens, latency_ms, error_code, created_at")
    .gte("created_at", since).order("created_at", { ascending: false }).limit(500);
  const rows = data ?? [];
  const ok = rows.filter((r) => r.status === "success");
  const tokens = rows.reduce((a, r) => a + (r.input_tokens ?? 0) + (r.output_tokens ?? 0), 0);
  const p95 = (() => {
    const l = ok.map((r) => r.latency_ms ?? 0).sort((a, b) => a - b);
    return l.length ? l[Math.floor(l.length * 0.95)] ?? 0 : 0;
  })();

  return (
    <>
      <PageHeader title="AI usage" description="Last 7 days. Logs contain no prompts, images or medical content — only feature, status, tokens and latency." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Calls" value={rows.length} />
        <Stat label="Success rate" value={rows.length ? `${Math.round((ok.length / rows.length) * 100)}%` : "—"} tone="teal" />
        <Stat label="Tokens" value={tokens.toLocaleString("en-IN")} />
        <Stat label="p95 latency" value={`${(p95 / 1000).toFixed(1)} s`} tone="amber" />
      </div>
      <Table head={["Time", "Feature", "Model", "Status", "Tokens (in/out)", "Latency"]} empty={!rows.length}>
        {rows.slice(0, 200).map((r) => (
          <tr key={r.id}>
            <Td>{fmtDate(r.created_at)}</Td>
            <Td>{r.feature.replaceAll("_", " ")}</Td>
            <Td className="text-xs">{r.model}</Td>
            <Td><Badge tone={r.status === "success" ? "green" : r.status === "rate_limited" ? "amber" : "red"}>{r.status}</Badge>{r.error_code ? <span className="ml-1 text-xs text-ink-500">{r.error_code}</span> : null}</Td>
            <Td>{r.input_tokens ?? "—"} / {r.output_tokens ?? "—"}</Td>
            <Td>{r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)} s` : "—"}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
