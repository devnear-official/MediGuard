// POST { medical_record_id } → extracts lab results from an uploaded report, stores them as an
// UNCONFIRMED lab report ("needs_review"). Flags are computed by the database trigger from the
// printed reference range, not by the AI. The user reviews/corrects values before confirming.
import { z } from "zod";
import { labExtractionSchema } from "../_shared/ai-schemas.ts";
import { blobToBase64, generateStructured } from "../_shared/gemini.ts";
import { handler, HttpError, json, readJson } from "../_shared/http.ts";
import { LAB_OCR_SYSTEM } from "../_shared/prompts.ts";
import { memberAccess, RECORDS_BUCKET, requireUser, userClient } from "../_shared/supabase.ts";

const Body = z.object({ medical_record_id: z.string().uuid() });

Deno.serve(handler("lab-report-analyze", ["POST"], async (req) => {
  const { medical_record_id } = await readJson(req, (v) => Body.parse(v));
  const sb = userClient(req);
  const user = await requireUser(sb);

  const { data: record } = await sb
    .from("medical_records")
    .select("id, family_member_id, storage_path, mime_type, record_date")
    .eq("id", medical_record_id)
    .maybeSingle();
  if (!record?.storage_path || !record.mime_type) throw new HttpError(404, "record_not_found");
  if ((await memberAccess(sb, record.family_member_id)) < 2) throw new HttpError(403, "forbidden");

  const { data: file } = await sb.storage.from(RECORDS_BUCKET).download(record.storage_path);
  if (!file) throw new HttpError(404, "file_not_found");

  const extraction = await generateStructured({
    feature: "lab_ocr",
    userId: user.id,
    system: LAB_OCR_SYSTEM,
    contents: [{
      role: "user",
      parts: [
        { inline_data: { mime_type: record.mime_type, data: await blobToBase64(file) } },
        { text: "Extract all test results from this report." },
      ],
    }],
    schema: labExtractionSchema,
    timeoutMs: 60_000,
  });

  if (!extraction.is_lab_report) return json(req, { status: "not_a_lab_report" }, 422);

  const today = new Date().toISOString().slice(0, 10);
  const { data: report, error } = await sb
    .from("lab_reports")
    .insert({
      family_member_id: record.family_member_id,
      medical_record_id: record.id,
      lab_name: extraction.lab_name,
      report_date: extraction.report_date && extraction.report_date <= today ? extraction.report_date : record.record_date,
      extraction_status: "needs_review",
      extraction_raw: extraction,
      extraction_confidence: extraction.overall_confidence,
    })
    .select("id")
    .single();
  if (error || !report) throw new HttpError(500, "save_failed");

  if (extraction.results.length) {
    const { error: resErr } = await sb.from("lab_report_results").insert(extraction.results.map((r, i) => ({
      lab_report_id: report.id,
      position: i,
      test_name: r.test_name,
      value_numeric: r.value_numeric,
      value_text: r.value_text,
      unit: r.unit,
      ref_low: r.ref_low,
      ref_high: r.ref_high,
      ref_text: r.ref_text,
      ai_confidence: r.confidence,
    })));
    if (resErr) throw new HttpError(500, "save_failed");
  }

  return json(req, { status: "needs_review", lab_report_id: report.id, count: extraction.results.length });
}));
