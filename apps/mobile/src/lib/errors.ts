import type { TranslationKey } from "@medibox/shared";

/** Maps Supabase / Edge Function / network errors to a user-facing i18n key. Never shows raw errors. */
export function errorKey(err: unknown): TranslationKey {
  const e = err as { code?: string; message?: string; status?: number } | null;
  const code = e?.code ?? "";
  const msg = (e?.message ?? "").toLowerCase();

  if (code === "network" || msg.includes("network request failed") || msg.includes("failed to fetch")) return "errors.network";
  if (code === "rate_limited" || code === "over_request_rate_limit" || e?.status === 429 || msg.includes("limit reached")) return "errors.rateLimited";
  if (code === "ai_unavailable") return "errors.aiUnavailable";
  if (code === "not_configured") return "errors.notConfigured";
  if (code === "file_too_large" || code === "payload_too_large") return "errors.fileTooLarge";
  if (code === "invalid_credentials" || msg.includes("invalid login credentials")) return "auth.invalidCredentials";
  if (code === "account_suspended") return "auth.suspended";
  if (code === "42501" || code === "forbidden" || e?.status === 403) return "errors.forbidden";
  if (code === "PGRST116" || code === "not_found" || code === "record_not_found" || e?.status === 404) return "errors.notFound";
  return "errors.generic";
}
