// POST { medical_record_id } → reads the uploaded prescription image/PDF (with the caller's
// permissions), extracts medicines with Gemini, stores the UNVERIFIED result as a prescription
// in "needs_review" state and returns it for the user's review screen.
// Nothing becomes a medication until the user confirms via confirm_prescription().
import { z } from "zod";
import { prescriptionExtractionSchema } from "../_shared/ai-schemas.ts";
import { blobToBase64, generateStructured } from "../_shared/gemini.ts";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { PRESCRIPTION_OCR_SYSTEM } from "../_shared/prompts.ts";
import { memberAccess, RECORDS_BUCKET, requireUser, userClient } from "../_shared/supabase.ts";

const Body = z.object({ medical_record_id: z.string().uuid() });

Deno.serve(handler("prescription-scan", ["POST"], async (req) => {
  const { medical_record_id } = await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const user = await requireUser(sb);

  const { data: record } = await sb
    .from("medical_records")
    .select("id, family_member_id, storage_path, mime_type, file_size")
    .eq("id", medical_record_id)
    .maybeSingle();
  if (!record?.storage_path || !record.mime_type) throw new HttpError(404, "record_not_found");
  if ((await memberAccess(sb, record.family_member_id)) < 2) throw new HttpError(403, "forbidden");

  const { data: file, error: dlErr } = await sb.storage.from(RECORDS_BUCKET).download(record.storage_path);
  if (dlErr || !file) throw new HttpError(404, "file_not_found");
  if (file.size > 10 * 1024 * 1024) throw new HttpError(413, "file_too_large");

  const extraction = await generateStructured({
    feature: "prescription_ocr",
    userId: user.id,
    system: PRESCRIPTION_OCR_SYSTEM,
    contents: [{
      role: "user",
      parts: [
        { inline_data: { mime_type: record.mime_type, data: await blobToBase64(file) } },
        { text: "Extract this prescription." },
      ],
    }],
    schema: prescriptionExtractionSchema,
  });

  if (!extraction.is_prescription) {
    return json(req, { status: "not_a_prescription", extraction }, 422);
  }

  // Suggest catalogue matches (still unverified — shown as suggestions in the review screen).
  const items = await Promise.all(extraction.items.map(async (item) => {
    const { data } = await sb.rpc("search_medicines", { p_query: item.medicine_name, p_limit: 3 });
    const best = (data ?? [])[0] as { id: string; brand_name: string; generic_name: string; score: number } | undefined;
    return { ...item, suggested_catalog: best && best.score >= 0.45 ? best : null };
  }));

  const { data: rx, error: rxErr } = await sb
    .from("prescriptions")
    .insert({
      family_member_id: record.family_member_id,
      medical_record_id: record.id,
      doctor_name: extraction.doctor_name,
      doctor_specialty: extraction.doctor_specialty,
      chamber: extraction.chamber,
      issued_date: extraction.issued_date && extraction.issued_date <= new Date().toISOString().slice(0, 10) ? extraction.issued_date : null,
      advice: extraction.advice,
      follow_up: extraction.follow_up,
      extraction_status: "needs_review",
      extraction_raw: extraction,
      extraction_confidence: extraction.overall_confidence,
    })
    .select("id")
    .single();
  if (rxErr || !rx) throw new HttpError(500, "save_failed");

  if (items.length) {
    const { error: itemErr } = await sb.from("prescription_items").insert(items.map((it, i) => ({
      prescription_id: rx.id,
      position: i,
      medicine_name: it.medicine_name,
      catalog_id: it.suggested_catalog?.id ?? null,
      strength: it.strength,
      dosage_form: it.dosage_form,
      dose_pattern: it.dose_pattern && /^\d+(\.\d+)?(\+\d+(\.\d+)?){2,3}$/.test(it.dose_pattern) ? it.dose_pattern : null,
      frequency_text: it.frequency_text ?? (it.dose_pattern && !/^\d+(\.\d+)?(\+\d+(\.\d+)?){2,3}$/.test(it.dose_pattern) ? it.dose_pattern : null),
      timing: it.timing,
      duration_days: it.duration_days,
      instructions: it.instructions,
      ai_confidence: it.confidence,
      user_verified: false,
    })));
    if (itemErr) throw new HttpError(500, "save_failed");
  }

  await sb.from("medical_records").update({
    ocr_text: [extraction.doctor_name, ...extraction.items.map((i) => i.medicine_name)].filter(Boolean).join(" "),
  }).eq("id", record.id);

  return json(req, { status: "needs_review", prescription_id: rx.id, extraction: { ...extraction, items } });
}));
