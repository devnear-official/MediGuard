// AUTO-COPIED from packages/shared/src/validation/ai.ts by scripts/sync-shared.mjs — do not edit.
/**
 * Structured-output schemas for AI services.
 *
 * This file must stay self-contained (imports only "zod") because it is
 * copied verbatim into supabase/functions/_shared/ai-schemas.ts by
 * scripts/sync-shared.mjs for use in Deno Edge Functions.
 *
 * Every AI result is treated as UNVERIFIED. Nothing produced here is saved
 * as a medication or confirmed record until the user reviews it.
 */
import { z } from "zod";

const confidence = z.number().min(0).max(1);
const nullableString = (max: number) => z.string().max(max).nullable();

export const extractedPrescriptionItemSchema = z.object({
  medicine_name: z.string().min(1).max(200),
  strength: nullableString(60),
  dosage_form: nullableString(60),
  /** Bangladeshi shorthand like "1+0+1" when printed/written. */
  dose_pattern: nullableString(20),
  frequency_text: nullableString(120),
  timing: z.enum(["before_meal", "after_meal", "with_meal", "any"]).nullable(),
  duration_days: z.number().int().min(1).max(3650).nullable(),
  instructions: nullableString(500),
  confidence,
});
export type ExtractedPrescriptionItem = z.infer<typeof extractedPrescriptionItemSchema>;

export const prescriptionExtractionSchema = z.object({
  is_prescription: z.boolean(),
  doctor_name: nullableString(120),
  doctor_specialty: nullableString(120),
  chamber: nullableString(200),
  issued_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  patient_name: nullableString(120),
  items: z.array(extractedPrescriptionItemSchema).max(30),
  advice: nullableString(1000),
  follow_up: nullableString(200),
  /** Text the model could not read reliably. */
  unreadable_notes: nullableString(500),
  overall_confidence: confidence,
});
export type PrescriptionExtraction = z.infer<typeof prescriptionExtractionSchema>;

export const extractedLabResultSchema = z.object({
  test_name: z.string().min(1).max(200),
  value_numeric: z.number().nullable(),
  value_text: nullableString(200),
  unit: nullableString(40),
  ref_low: z.number().nullable(),
  ref_high: z.number().nullable(),
  ref_text: nullableString(200),
  confidence,
});
export type ExtractedLabResult = z.infer<typeof extractedLabResultSchema>;

export const labExtractionSchema = z.object({
  is_lab_report: z.boolean(),
  lab_name: nullableString(200),
  report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  patient_name: nullableString(120),
  results: z.array(extractedLabResultSchema).max(200),
  overall_confidence: confidence,
});
export type LabExtraction = z.infer<typeof labExtractionSchema>;

export const labExplanationSchema = z.object({
  summary_bn: z.string().min(1).max(4000),
  summary_en: z.string().min(1).max(4000),
  items: z
    .array(
      z.object({
        test_name: z.string().max(200),
        explanation_bn: z.string().max(1000),
        explanation_en: z.string().max(1000),
      }),
    )
    .max(200),
  questions_for_doctor_bn: z.array(z.string().max(300)).max(10),
  questions_for_doctor_en: z.array(z.string().max(300)).max(10),
  urgent_attention: z.boolean(),
});
export type LabExplanation = z.infer<typeof labExplanationSchema>;

export const assistantReplySchema = z.object({
  answer: z.string().min(1).max(8000),
  /** Model flags that the user should seek care urgently. */
  urgent: z.boolean(),
  /** The question asks for diagnosis/prescription/dose change, which we refuse. */
  out_of_scope: z.boolean(),
  sources: z
    .array(z.object({ title: z.string().max(300), url: z.string().url().nullable() }))
    .max(10),
  used_records: z.array(z.string().max(120)).max(20),
});
export type AssistantReply = z.infer<typeof assistantReplySchema>;

export const medicalSummarySchema = z.object({
  summary_bn: z.string().max(6000),
  summary_en: z.string().max(6000),
  questions_for_doctor_bn: z.array(z.string().max(300)).max(10),
  questions_for_doctor_en: z.array(z.string().max(300)).max(10),
});
export type MedicalSummary = z.infer<typeof medicalSummarySchema>;
