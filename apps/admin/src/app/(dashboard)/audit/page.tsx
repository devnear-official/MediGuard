import { fmtDate, PageHeader, Pagination, SearchBox, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const PAGE = 100;

export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireCapability("viewAuditLogs");
  const { q, page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const supabase = await createClient();
  let query = supabase.from("audit_logs").select("*");
  const s = (q ?? "").replace(/[%_,()]/g, "").trim();
  if (s) query = query.or(`action.ilike.%${s}%,entity_type.ilike.%${s}%,entity_id.ilike.%${s}%`);
  const { data } = await query.order("created_at", { ascending: false }).range((page - 1) * PAGE, page * PAGE);
  const rows = (data ?? []).slice(0, PAGE);
  return (
    <>
      <PageHeader title="Audit log" description="Who changed what and when. Entries never include medical content. The log is append-only." />
      <SearchBox defaultValue={q} placeholder="Action, table or id" />
      <Table head={["Time", "Actor", "Action", "Entity", "Details"]} empty={!rows.length}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td className="whitespace-nowrap">{fmtDate(r.created_at)}</Td>
            <Td className="font-mono text-xs">{r.actor_id ? r.actor_id.slice(0, 8) : "system"}</Td>
            <Td>{r.action}</Td>
            <Td><span>{r.entity_type}</span><p className="font-mono text-xs text-ink-500">{r.entity_id?.slice(0, 13)}</p></Td>
            <Td className="max-w-sm break-words font-mono text-xs text-ink-700">{JSON.stringify(r.metadata)}</Td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} hasNext={(data?.length ?? 0) > PAGE} base={`/audit${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
    </>
  );
}
