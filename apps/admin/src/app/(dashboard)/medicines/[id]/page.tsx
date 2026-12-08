import { medicineCatalogSchema, medicinePriceSchema } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Badge, Card, Field, fmtDate, PageHeader, Table, Td } from "@/components/ui";
import { dbError, formObject, parseForm, type ActionResult } from "@/lib/actions";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function saveMedicine(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  "use server";
  const staff = await requireCapability("manageMedicineCatalog");
  const id = String(fd.get("id"));
  const raw = formObject(fd, [], ["is_verified", "is_active"]);
  const p = parseForm(medicineCatalogSchema, raw);
  if (p.error) return p.error;
  const v = p.data!;
  const row = {
    brand_name: v.brand_name, generic_name: v.generic_name, strength: v.strength ?? null, dosage_form: v.dosage_form ?? null,
    manufacturer: v.manufacturer ?? null, description_en: v.description_en ?? null, description_bn: v.description_bn ?? null, source: v.source,
    is_active: raw.is_active as boolean,
    is_verified: raw.is_verified as boolean,
    verified_by: raw.is_verified ? staff.id : null,
    verified_at: raw.is_verified ? new Date().toISOString() : null,
  };
  const supabase = await createClient();
  const res = id === "new"
    ? await supabase.from("medicine_catalog").insert(row).select("id").single()
    : await supabase.from("medicine_catalog").update(row).eq("id", id).select("id").single();
  if (res.error) return dbError(res.error);
  revalidatePath("/medicines");
  if (id === "new") redirect(`/medicines/${res.data.id}`);
  return { ok: true, message: "Saved." };
}

async function addPrice(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  "use server";
  const staff = await requireCapability("manageMedicineCatalog");
  const p = parseForm(medicinePriceSchema, formObject(fd));
  if (p.error) return p.error;
  const v = p.data!;
  const supabase = await createClient();
  const { error } = await supabase.from("medicine_prices").insert({
    catalog_id: v.catalog_id, unit_price: v.unit_price, pack_size: v.pack_size ?? null, effective_date: v.effective_date,
    source: v.source, verified_by: staff.id, verified_at: new Date().toISOString(),
  });
  if (error) return dbError(error);
  revalidatePath(`/medicines/${v.catalog_id}`);
  return { ok: true, message: "Price added." };
}

export default async function MedicineEditor({ params }: { params: Promise<{ id: string }> }) {
  await requireCapability("manageMedicineCatalog");
  const { id } = await params;
  const supabase = await createClient();
  const { data: m } = id === "new" ? { data: null } : await supabase.from("medicine_catalog").select("*, medicine_prices(*)").eq("id", id).maybeSingle();
  if (id !== "new" && !m) notFound();

  return (
    <>
      <PageHeader title={m ? `${m.brand_name} ${m.strength ?? ""}` : "Add medicine"}
        action={m ? <Badge tone={m.is_verified ? "green" : "amber"}>{m.is_verified ? `verified ${fmtDate(m.verified_at)}` : "unverified"}</Badge> : undefined} />
      <ActionForm action={saveMedicine} className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <Card className="grid gap-4 md:grid-cols-3">
          <Field label="Brand name" name="brand_name"><input id="brand_name" name="brand_name" defaultValue={m?.brand_name ?? ""} required /></Field>
          <Field label="Generic name" name="generic_name"><input id="generic_name" name="generic_name" defaultValue={m?.generic_name ?? ""} required /></Field>
          <Field label="Strength" name="strength"><input id="strength" name="strength" defaultValue={m?.strength ?? ""} placeholder="500 mg" /></Field>
          <Field label="Dosage form" name="dosage_form"><input id="dosage_form" name="dosage_form" defaultValue={m?.dosage_form ?? ""} placeholder="Tablet" /></Field>
          <Field label="Manufacturer" name="manufacturer"><input id="manufacturer" name="manufacturer" defaultValue={m?.manufacturer ?? ""} /></Field>
          <Field label="Source" name="source" hint="e.g. DGDA registration list, leaflet"><input id="source" name="source" defaultValue={m?.source ?? ""} required /></Field>
        </Card>
        <div className="grid gap-4 md:grid-cols-2">
          <Card><Field label="Information (Bangla)" name="description_bn"><textarea id="description_bn" name="description_bn" rows={6} defaultValue={m?.description_bn ?? ""} lang="bn" /></Field></Card>
          <Card><Field label="Information (English)" name="description_en"><textarea id="description_en" name="description_en" rows={6} defaultValue={m?.description_en ?? ""} /></Field></Card>
        </div>
        <Card className="flex gap-6">
          <label className="flex items-center gap-2"><input type="checkbox" name="is_verified" defaultChecked={!!m?.is_verified} /> Verified by me</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={m ? m.is_active : true} /> Visible in app</label>
        </Card>
        <SubmitButton>Save</SubmitButton>
      </ActionForm>

      {m ? (
        <>
          <h2 className="mb-3 mt-8 text-lg font-semibold">Prices</h2>
          <Table head={["Effective", "Unit price", "Pack", "Source", "Verified"]} empty={!m.medicine_prices.length}>
            {[...m.medicine_prices].sort((a, b) => b.effective_date.localeCompare(a.effective_date)).map((p) => (
              <tr key={p.id}>
                <Td>{fmtDate(p.effective_date)}</Td><Td>৳{p.unit_price}</Td><Td>{p.pack_size ? `${p.pack_size} (৳${p.pack_price})` : "—"}</Td>
                <Td className="text-xs">{p.source}</Td><Td>{p.verified_at ? <Badge tone="green">yes</Badge> : <Badge tone="amber">no</Badge>}</Td>
              </tr>
            ))}
          </Table>
          <Card className="mt-4">
            <ActionForm action={addPrice} className="grid items-end gap-3 md:grid-cols-5">
              <input type="hidden" name="catalog_id" value={m.id} />
              <Field label="Unit price (৳)" name="unit_price"><input id="unit_price" name="unit_price" type="number" step="0.01" min="0" required /></Field>
              <Field label="Pack size" name="pack_size"><input id="pack_size" name="pack_size" type="number" min="1" /></Field>
              <Field label="Effective date" name="effective_date"><input id="effective_date" name="effective_date" type="date" required /></Field>
              <Field label="Source" name="source"><input id="source_p" name="source" required /></Field>
              <SubmitButton>Add verified price</SubmitButton>
            </ActionForm>
          </Card>
        </>
      ) : null}
    </>
  );
}
