// Minimal Gemini REST client with JSON output, timeouts, one retry and zod validation.
// The API key never leaves the server.
import type { z } from "zod";
import { HttpError, requireEnv } from "./http.ts";
import { adminClient } from "./supabase.ts";

export type AiFeature = "prescription_ocr" | "lab_ocr" | "lab_explain" | "assistant" | "medical_summary" | "document_extract";

const API = "https://generativelanguage.googleapis.com/v1beta/models";

export function geminiModel(): string {
  return Deno.env.get("GEMINI_MODEL") ?? "gemini-3.8-flash";
}

export interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}
export interface GeminiTurn {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface CallOptions<T> {
  feature: AiFeature;
  userId: string;
  system: string;
  contents: GeminiTurn[];
  schema: z.ZodType<T>;
  temperature?: number;
  timeoutMs?: number;
}

const HOURLY_LIMITS: Record<AiFeature, number> = {
  prescription_ocr: 20,
  lab_ocr: 20,
  lab_explain: 20,
  assistant: 60,
  medical_summary: 20,
  document_extract: 20,
};

async function logUsage(
  userId: string, feature: AiFeature, status: string, latency: number,
  usage?: { promptTokenCount?: number; candidatesTokenCount?: number }, errorCode?: string,
) {
  try {
    await adminClient().from("ai_usage_logs").insert({
      user_id: userId, feature, model: geminiModel(), status, latency_ms: latency,
      input_tokens: usage?.promptTokenCount ?? null, output_tokens: usage?.candidatesTokenCount ?? null,
      error_code: errorCode ?? null,
    });
  } catch {
    // usage logging must never break the request
  }
}

export async function enforceRateLimit(userId: string, feature: AiFeature): Promise<void> {
  const { data, error } = await adminClient().rpc("ai_calls_last_hour", { p_user: userId, p_feature: feature });
  if (error) throw new HttpError(500, "rate_limit_check_failed");
  if (Number(data) >= HOURLY_LIMITS[feature]) {
    await logUsage(userId, feature, "rate_limited", 0);
    throw new HttpError(429, "rate_limited", "Too many AI requests. Please try again later.");
  }
}

/** Calls Gemini and returns output that has passed schema validation. */
export async function generateStructured<T>(opts: CallOptions<T>): Promise<T> {
  const key = requireEnv("GEMINI_API_KEY");
  await enforceRateLimit(opts.userId, opts.feature);

  const body = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: opts.contents,
    generationConfig: {
      temperature: opts.temperature ?? 0.1,
      responseMimeType: "application/json",
      maxOutputTokens: 8192,
    },
    safetySettings: [
      { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
    ],
  };

  const started = Date.now();
  let lastError = "provider_error";
  for (let attempt = 0; attempt < 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 45_000);
    try {
      const res = await fetch(`${API}/${geminiModel()}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      if (res.status === 429 || res.status >= 500) {
        lastError = `provider_${res.status}`;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      if (!res.ok) {
        lastError = `provider_${res.status}`;
        break;
      }
      const payload = await res.json();
      const text: string | undefined = payload?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text ?? "")
        .join("");
      if (!text) {
        lastError = payload?.promptFeedback?.blockReason ? "blocked" : "empty_response";
        break;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        lastError = "invalid_json";
        continue;
      }
      const result = opts.schema.safeParse(parsed);
      if (!result.success) {
        lastError = "schema_mismatch";
        continue;
      }
      await logUsage(opts.userId, opts.feature, "success", Date.now() - started, payload.usageMetadata);
      return result.data;
    } catch (e) {
      lastError = (e as Error).name === "AbortError" ? "timeout" : "network";
    } finally {
      clearTimeout(timer);
    }
  }
  await logUsage(
    opts.userId, opts.feature,
    lastError === "schema_mismatch" || lastError === "invalid_json" ? "validation_failed" : "provider_error",
    Date.now() - started, undefined, lastError,
  );
  throw new HttpError(502, "ai_unavailable", "The AI service could not process this request. Please try again.");
}

/** Base64 of a Blob without blowing the stack on large files. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
