import type { Tone } from "@/components/ui";

export const SCAN_STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Waiting to be analysed", tone: "info" }, processing: { label: "Analysing…", tone: "info" }, needs_review: { label: "Ready for your review", tone: "warn" },
  confirmed: { label: "Confirmed", tone: "ok" }, failed: { label: "Analysis failed", tone: "danger" }, rejected: { label: "Rejected", tone: "neutral" },
};

export interface FieldRes { value: string | null; confidence: number; flags: string[]; source_text?: string | null }
export interface EngineMedicine {
  raw_text: string; name: FieldRes; generic_suggestion?: { generic: string; score: number } | null; strength: FieldRes; dose_form: FieldRes; route: FieldRes; dose: FieldRes;
  dose_pattern: FieldRes; frequency: FieldRes; timing: FieldRes; duration: FieldRes; refill: FieldRes; instructions: FieldRes; flags: string[]; needs_review: boolean;
}
export interface EngineResult { fields: Record<string, FieldRes>; medicines: EngineMedicine[]; tests: FieldRes[]; warnings: string[]; ocr: { backends: string[]; mean_confidence: number | null }; raw_text: string }

export const FLAG_TEXT: Record<string, string> = {
  missing: "not found on the prescription", low_ocr_confidence: "hard to read", ocr_fixed: "a character was corrected (e.g. l→1) — check",
  ambiguous_dose_pattern: "more than one dose pattern found", ambiguous_frequency: "conflicting frequency", ambiguous_duration: "conflicting durations",
  multiple_strengths: "more than one strength", conflict_frequency: "dose pattern and frequency disagree", ocr_disagreement: "readings disagree",
  unrecognized_medicine: "name not recognised", uncertain_medicine_name: "name may be misspelled", no_dosing_info: "no dosing information found",
  approx_month: "month counted as 30 days", ambiguous_day_month: "day/month order unclear", two_digit_year: "2-digit year", from_pattern: "taken from the dose pattern",
  loosely_attached: "loosely matched text", name_unreadable: "name unreadable", varies_by_time: "amount differs by time", fraction: "fraction converted",
};
export const flagText = (flags: string[]) => flags.filter((f) => f !== "cross_checked" && FLAG_TEXT[f]).map((f) => FLAG_TEXT[f]).join("; ");
