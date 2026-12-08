import { BD_DIVISIONS, FACILITY_TYPES, hospitalSchema, pharmacyInputSchema } from "@medibox/shared";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Card, Field, PageHeader } from "@/components/ui";
import { dbError, formObject, parseForm, type ActionResult } from "@/lib/actions";
import { requireCapability } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

async function save(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  "use server";
  await requireCapability("manageDirectory");
  const kind = String(fd.get("kind"));
  const id = String(fd.get("id"));
  const raw = formObject(fd, ["services"], ["is_24_7", "is_verified", "is_active"]);
  if (typeof raw.services === "object") raw.services = [];
  raw.services = String(fd.get("services_text") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const supabase = await createClient();
  const meta = {
    is_verified: raw.is_verified as boolean,
    verified_at: raw.is_verified ? new Date().toISOString() : null,
    is_active: raw.is_active as boolean,
  };
  let res;
  if (kind === "hospitals") {
    const p = parseForm(hospitalSchema, raw);
    if (p.error) return p.error;
    const v = p.data!;
    const row = { ...v, name_bn: v.name_bn ?? null, upazila: v.upazila ?? null, phone: v.phone ?? null, emergency_phone: v.emergency_phone ?? null, website: v.website ?? null, source: v.source ?? null, ...meta };
    res = id === "new" ? await supabase.from("hospitals").insert(row).select("id").single() : await supabase.from("hospitals").update(row).eq("id", id).select("id").single();
  } else {
    const p = parseForm(pharmacyInputSchema, raw);
    if (p.error) return p.error;
    const v = p.data!;
    const row = { ...v, name_bn: v.name_bn ?? null, upazila: v.upazila ?? null, phone: v.phone ?? null, source: v.source ?? null, ...meta };
    res = id === "new" ? await supabase.from("pharmacies").insert(row).select("id").single() : await supabase.from("pharmacies").update(row).eq("id", id).select("id").single();
  }
  if (res.error) return dbError(res.error);
  revalidatePath(`/directory/${kind}`);
  if (id === "new") redirect(`/directory/${kind}/${res.data.id}`);
  return { ok: true, message: "Saved." };
}

export default async function DirectoryItem({ params }: { params: Promise<{ kind: string; id: string }> }) {
  await requireCapability("manageDirectory");
  const { kind, id } = await params;
  if (kind !== "hospitals" && kind !== "pharmacies") notFound();
  const supabase = await createClient();
  const { data: r } = id === "new" ? { data: null } : await supabase.from(kind).select("*").eq("id", id).maybeSingle();
  if (id !== "new" && !r) notFound();
  const h = r as Record<string, unknown> | null;
  const val = (k: string) => (h?.[k] == null ? "" : String(h[k]));

  return (
    <>
      <PageHeader title={id === "new" ? `Add ${kind === "hospitals" ? "hospital" : "pharmacy"}` : val("name_en")} />
      <ActionForm action={save} className="space-y-4">
        <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
        <Card className="grid gap-4 md:grid-cols-2">
          <Field label="Name (English)" name="name_en"><input id="name_en" name="name_en" defaultValue={val("name_en")} required /></Field>
          <Field label="Name (Bangla)" name="name_bn"><input id="name_bn" name="name_bn" defaultValue={val("name_bn")} lang="bn" /></Field>
          {kind === "hospitals" ? (
            <Field label="Type" name="facility_type">
              <select id="facility_type" name="facility_type" defaultValue={val("facility_type") || "government_hospital"}>
                {FACILITY_TYPES.map((f) => <option key={f} value={f}>{f.replaceAll("_", " ")}</option>)}
              </select>
            </Field>
          ) : null}
          <Field label="Division" name="division">
            <select id="division" name="division" defaultValue={val("division") || "Dhaka"}>{BD_DIVISIONS.map((d) => <option key={d}>{d}</option>)}</select>
          </Field>
          <Field label="District" name="district"><input id="district" name="district" defaultValue={val("district")} required /></Field>
          <Field label="Upazila / area" name="upazila"><input id="upazila" name="upazila" defaultValue={val("upazila")} /></Field>
          <Field label="Address" name="address"><input id="address" name="address" defaultValue={val("address")} required /></Field>
          <Field label="Latitude" name="latitude" hint="Bangladesh: 20–27"><input id="latitude" name="latitude" type="number" step="any" defaultValue={val("latitude")} required /></Field>
          <Field label="Longitude" name="longitude" hint="Bangladesh: 88–93"><input id="longitude" name="longitude" type="number" step="any" defaultValue={val("longitude")} required /></Field>
          <Field label="Phone" name="phone"><input id="phone" name="phone" defaultValue={val("phone")} /></Field>
          {kind === "hospitals" ? (
            <>
              <Field label="Emergency phone" name="emergency_phone"><input id="emergency_phone" name="emergency_phone" defaultValue={val("emergency_phone")} /></Field>
              <Field label="Website" name="website"><input id="website" name="website" type="url" defaultValue={val("website")} /></Field>
              <Field label="Services" name="services_text" hint="Comma separated"><input id="services_text" name="services_text" defaultValue={((h?.services as string[]) ?? []).join(", ")} /></Field>
            </>
          ) : null}
          <Field label="Source" name="source" hint="Where this information was confirmed (e.g. DGHS facility registry, phone call on date)"><input id="source" name="source" defaultValue={val("source")} /></Field>
        </Card>
        <Card className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2"><input type="checkbox" name="is_24_7" defaultChecked={!!h?.is_24_7} /> Open 24/7</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="is_verified" defaultChecked={!!h?.is_verified} /> Verified</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={h ? !!h.is_active : true} /> Visible in app</label>
        </Card>
        <SubmitButton>Save</SubmitButton>
      </ActionForm>
    </>
  );
}
