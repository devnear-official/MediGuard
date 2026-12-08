import Link from "next/link";
import { Badge, LinkButton, PageHeader, Pagination, SearchBox, Table, Td } from "@/components/ui";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const PAGE = 50;

export default async function Medicines({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  await requireCapability("manageMedicineCatalog");
  const { q, page: p } = await searchParams;
  const page = Math.max(1, Number(p) || 1);
  const supabase = await createClient();
  let query = supabase.from("medicine_catalog").select("id, brand_name, generic_name, strength, dosage_form, manufacturer, is_verified, is_active");
  const s = (q ?? "").replace(/[%_,()]/g, "").trim();
  if (s) query = query.or(`brand_name.ilike.%${s}%,generic_name.ilike.%${s}%,manufacturer.ilike.%${s}%`);
  const { data } = await query.order("brand_name").range((page - 1) * PAGE, page * PAGE);
  const rows = (data ?? []).slice(0, PAGE);
  return (
    <>
      <PageHeader title="Medicine catalogue" description="Every entry and price needs a source. Users see an “unverified” badge until a reviewer verifies it."
        action={<LinkButton href="/medicines/new">Add medicine</LinkButton>} />
      <SearchBox defaultValue={q} placeholder="Brand, generic or manufacturer" />
      <Table head={["Brand", "Generic", "Form", "Manufacturer", "Status"]} empty={!rows.length}>
        {rows.map((m) => (
          <tr key={m.id}>
            <Td><Link href={`/medicines/${m.id}`} className="font-medium text-brand-700 hover:underline">{m.brand_name} {m.strength ?? ""}</Link></Td>
            <Td>{m.generic_name}</Td>
            <Td>{m.dosage_form ?? "—"}</Td>
            <Td>{m.manufacturer ?? "—"}</Td>
            <Td><div className="flex gap-1"><Badge tone={m.is_verified ? "green" : "amber"}>{m.is_verified ? "verified" : "unverified"}</Badge>{!m.is_active ? <Badge tone="red">hidden</Badge> : null}</div></Td>
          </tr>
        ))}
      </Table>
      <Pagination page={page} hasNext={(data?.length ?? 0) > PAGE} base={`/medicines${q ? `?q=${encodeURIComponent(q)}` : ""}`} />
    </>
  );
}
