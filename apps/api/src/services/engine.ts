import { z } from "zod";
import type { Config } from "../config";
import { HttpError } from "../lib/errors";
import { geminiEngine } from "./gemini";

const field = z.object({ value: z.string().nullable(), confidence: z.number().min(0).max(1), flags: z.array(z.string()).default([]), source_text: z.string().nullable().optional() }).passthrough();
const medicine = z.object({
  raw_text: z.string(), name: field, generic_suggestion: z.object({ generic: z.string(), score: z.number(), source: z.string() }).nullable().optional(),
  strength: field, dose_form: field, route: field, dose: field, dose_pattern: field, frequency: field, timing: field, duration: field, refill: field, instructions: field,
  flags: z.array(z.string()).default([]), needs_review: z.boolean(),
}).passthrough();

/** Contract of services/prescription-engine (schema_version "1"). Anything else is rejected, never trusted. */
export const EngineResult = z.object({
  schema_version: z.literal("1"), engine_version: z.string(), requires_review: z.literal(true),
  ocr: z.object({ backends: z.array(z.string()), mean_confidence: z.number().nullable() }).passthrough(),
  // Optional so older engines still validate. Absent = native only.
  hybrid: z.object({
    mode: z.string(), gemini_requested: z.boolean(), gemini_used: z.boolean(), skipped_reason: z.string().nullable().optional(),
    fusion_status: z.enum(["native_only", "agreed", "needs_review", "conflicts"]), summary: z.record(z.string(), z.number()).default({}),
    fields: z.array(z.object({ field: z.string(), scope: z.string(), status: z.string(), review_required: z.boolean() }).passthrough()).default([]),
    gemini_only_medicines: z.array(z.record(z.string(), z.unknown())).default([]),
  }).passthrough().optional(),
  fields: z.record(z.string(), field), medicines: z.array(medicine), tests: z.array(field), warnings: z.array(z.string()), page_count: z.number(), raw_text: z.string(),
}).passthrough();
export type EngineResultT = z.infer<typeof EngineResult>;

export class EngineError extends Error {
  constructor(message: string, public retryable: boolean) { super(message); }
}
export interface AnalyzeOptions { mode: "native" | "smart" | "full"; geminiConsent: boolean }
export interface Engine { analyze(bytes: Buffer, mime: string, opts?: AnalyzeOptions): Promise<EngineResultT> }

export const httpEngineConfigured = (c: Config) => !!(c.PRESCRIPTION_SERVICE_URL && c.PRESCRIPTION_SERVICE_TOKEN);
export const directGeminiConfigured = (c: Config) => c.GEMINI_DIRECT !== "off" && !!c.GEMINI_API_KEY;
export const engineConfigured = (c: Config) =>
  c.GEMINI_DIRECT === "always" ? !!c.GEMINI_API_KEY : directGeminiConfigured(c) || httpEngineConfigured(c);

export function selectEngine(c: Config): Engine {
  if (c.GEMINI_DIRECT === "always") return c.GEMINI_API_KEY ? geminiEngine(c) : unconfiguredEngine();
  if (c.GEMINI_DIRECT === "auto" && c.GEMINI_API_KEY && !httpEngineConfigured(c)) return geminiEngine(c);
  if (httpEngineConfigured(c)) return httpEngine(c);
  return unconfiguredEngine();
}

export function httpEngine(c: Config): Engine {
  return {
    async analyze(bytes, mime, opts) {
      const form = new FormData();
      form.append("mode", opts?.mode ?? "native");
      form.append("gemini_consent", opts?.geminiConsent ? "true" : "false");
      form.append("file", new Blob([new Uint8Array(bytes)], { type: mime }), mime === "application/pdf" ? "rx.pdf" : "rx");
      let res: Response;
      try {
        res = await fetch(`${c.PRESCRIPTION_SERVICE_URL!.replace(/\/$/, "")}/v1/analyze`, {
          method: "POST", headers: { authorization: `Bearer ${c.PRESCRIPTION_SERVICE_TOKEN}` }, body: form, signal: AbortSignal.timeout(120_000),
        });
      } catch {
        throw new EngineError("Prescription engine unreachable or timed out", true);
      }
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new EngineError(`Engine responded ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`, res.status >= 500 || res.status === 429);
      }
      const parsed = EngineResult.safeParse(await res.json().catch(() => null));
      if (!parsed.success) throw new EngineError("Engine returned an invalid response (schema mismatch)", false);
      return parsed.data;
    },
  };
}

export function unconfiguredEngine(): Engine {
  return { analyze: async () => { throw new HttpError(503, "engine_not_configured", "Prescription engine is not configured."); } };
}
