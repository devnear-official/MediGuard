import type { Tone } from "@/components/ui";

export const SCAN_STATUS: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Waiting to be analysed", tone: "info" }, processing: { label: "Analysing…", tone: "info" }, needs_review: { label: "Ready for your review", tone: "warn" },
  confirmed: { label: "Confirmed", tone: "ok" }, failed: { label: "Analysis failed", tone: "danger" }, rejected: { label: "Rejected", tone: "neutral" },
};

export interface FieldRes { value: string | null; confidence: number; flags: string[]; source_text?: string | null }
export interface EngineMedicine {
  raw_text: string; name: FieldRes; generic_suggestion?: { generic: string; score: number } | null; strength: FieldRes; dose_form: FieldRes; route: FieldRes; dose: FieldRes;
  dose_pattern: FieldRes; frequency: FieldRes; timing: FieldRes; duration: FieldRes; refill: FieldRes; instructions: FieldRes; flags: string[]; needs_review: boolean; source?: "ocr" | "handwriting_model" | "ai"; region?: number[] | null; region_page?: number; alternatives?: string[];
}
export interface HybridField {
  field: string; scope: string; native_result: string | null; gemini_result: string | null; final_result: string | null; native_confidence: number | null;
  agreement: boolean | null; status: "agreed" | "native_only" | "conflicting" | "candidate" | "unreadable"; review_required: boolean; flags: string[]; alternatives: string[];
}
export interface GeminiCandidate { name: string | null; strength: string | null; dose_pattern: string | null; frequency: string | null; duration_days: string | null; legibility: string; alternatives: string[] }
export interface Hybrid {
  mode: string; gemini_requested: boolean; gemini_used: boolean; skipped_reason: string | null; fusion_status: "native_only" | "agreed" | "needs_review" | "conflicts";
  summary: Record<string, number>; fields: HybridField[]; gemini_only_medicines: GeminiCandidate[]; model?: string | null;
}
export interface HwRegion {
  page: number; box: [number, number, number, number]; detector_score: number; status: "accepted" | "uncertain" | "unknown"; name: string | null; generic: string | null;
  probability: number; candidates: { name: string; generic: string; probability: number }[]; matched_medicine: number | null;
}
export interface Handwriting { used: boolean; regions: HwRegion[]; recognizer?: { classes: number; version: string } | null; vocabulary_note?: string }
export interface EngineResult { fields: Record<string, FieldRes>; medicines: EngineMedicine[]; tests: FieldRes[]; warnings: string[]; ocr: { backends: string[]; mean_confidence: number | null }; raw_text: string; hybrid?: Hybrid; handwriting?: Handwriting }

/** Why the AI second reader did not run, in words a patient understands. */
export const SKIP_TEXT: Record<string, string> = {
  mode_native: "the second reader is switched off.", no_consent: "you have not allowed AI assistance in Settings.",
  gemini_disabled: "AI assistance is turned off by the administrator.", no_api_key: "AI assistance is not configured.",
  smart_not_needed: "the first reading looked clear, so no second reader was needed.",
};
export const skipText = (r: string | null) => (r ? SKIP_TEXT[r] ?? (r.startsWith("error:") ? "the AI reader was unavailable, so only the MediBox reading is shown." : r) : "");

export const HYBRID_STATUS: Record<HybridField["status"], { label: string; tone: Tone }> = {
  agreed: { label: "Both readers agree", tone: "ok" }, native_only: { label: "Read by one reader", tone: "neutral" },
  conflicting: { label: "Conflicting results", tone: "danger" }, candidate: { label: "Possible reading, unconfirmed", tone: "warn" }, unreadable: { label: "Unreadable", tone: "danger" },
};

export const FLAG_TEXT: Record<string, string> = {
  missing: "not found on the prescription", low_ocr_confidence: "hard to read", ocr_fixed: "a character was corrected (e.g. l→1) — check",
  ambiguous_dose_pattern: "more than one dose pattern found", ambiguous_frequency: "conflicting frequency", ambiguous_duration: "conflicting durations",
  multiple_strengths: "more than one strength", conflict_frequency: "dose pattern and frequency disagree", ocr_disagreement: "readings disagree",
  unrecognized_medicine: "name not recognised", uncertain_medicine_name: "name may be misspelled", no_dosing_info: "no dosing information found",
  approx_month: "month counted as 30 days", ambiguous_day_month: "day/month order unclear", two_digit_year: "2-digit year", from_pattern: "taken from the dose pattern",
  hybrid_conflict: "the two readers disagree", critical_unit_mismatch: "units differ (e.g. mg vs mcg): check carefully", critical_strength_mismatch: "the number differs (check the decimal point)",
  critical_duration_mismatch: "durations differ", lookalike_name: "similar-looking medicine names", gemini_only_candidate: "only the AI reader saw this", not_seen_by_gemini: "the AI reader did not find this medicine",
  handwriting_model: "name suggested by the handwriting model (it only knows a fixed list of medicines)", closed_vocabulary: "only names the model was trained on can appear here", needs_check_against_original: "check against the original",
  ai_reading: "read by the AI reader: check against the paper",
  loosely_attached: "loosely matched text", name_unreadable: "name unreadable", varies_by_time: "amount differs by time", fraction: "fraction converted",
};
export const flagText = (flags: string[]) => flags.filter((f) => f !== "cross_checked" && FLAG_TEXT[f]).map((f) => FLAG_TEXT[f]).join("; ");
