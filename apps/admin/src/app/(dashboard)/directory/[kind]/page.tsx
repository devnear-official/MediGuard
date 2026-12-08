import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, LinkButton, PageHeader, Pagination, SearchBox, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const PAGE = 50;

export default async function Directory({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireCapability("manageDirectory");
  const { kind } = await params;
  if (kind !== "hospitals" && kind !== "pharmacies") notFound();
  const { q, page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const supabase = await createClient();
  let query = supabase.from(kind).select("id, name_en, name_bn, district, is_24_7, is_verified, is_active, source");
  const s = (q ?? "").replace(/[%_,()]/g, "").trim();
  if (s) query = query.or(`name_en.ilike.%${s}%,name_bn.ilike.%${s}%,district.ilike.%${s}%`);
  const { data } = await query.order("name_en").range((page - 1) * PAGE, page * PAGE);
  const rows = (data ?? []).slice(0, PAGE);

  return (
    <>
      <PageHeader title={kind === "hospitals" ? "Hospitals & clinics" : "Pharmacies"}
        description="Directory entries are public. Mark an entry verified only after confirming it with an official source."
        action={<LinkButton href={`/directory/${kind}/new`}>Add</LinkButton>} />
      <SearchBox defaultValue={q} placeholder="Name or district" />
      <Table head={["Name", "District", "Status", "Source"]} empty={!rows.length}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td><Link href={`/directory/${kind}/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.name_en}</Link><p className="text-xs text-ink-500">{r.name_bn}</p></Td>
            <Td>{r.district}</Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                <Badge tone={r.is_verified ? "green" : "amber"}>{r.is_verified ? "verified" : "unverified"}</Badge>
                {!r.is_active ? <Badge tone="red">hidden</Badge> : null}
                {r.is_24_7 ? <Badge tone="teal">24/7</Badge> : null}
              </div>
            </Td>
            <Td className="max-w-xs truncate text-xs text-ink-500">{r.source}</Td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} hasNext={(data?.length ?? 0) > PAGE} base={`/directory/${kind}${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
    </>
  );
}
