"use client";

/** Browser-side API client. Talks only to this site's /api/proxy (cookies, no tokens in JS). */
export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: Record<string, string[]>, public code?: string) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; raw?: BodyInit; contentType?: string } = {}): Promise<T> {
  const method = opts.method ?? "GET";
  let res: Response;
  try {
    res = await fetch(`/api/proxy/${path}`, {
      method,
      headers: opts.raw
        ? opts.contentType ? { "content-type": opts.contentType } : undefined
        : opts.body !== undefined ? { "content-type": "application/json" } : undefined,
      body: opts.raw ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "You appear to be offline. Check your connection and try again.");
  }
  if (res.status === 401 && typeof window !== "undefined" && !path.startsWith("auth/")) {
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    throw new ApiError(401, "Please sign in again");
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (res.status === 403 && data?.error?.code === "password_change_required" && typeof window !== "undefined") window.location.assign("/change-password");
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? "Something went wrong", data?.error?.details, data?.error?.code);
  return data as T;
}

/** Same, for the cookie-setting auth endpoints. */
export async function authPost<T = unknown>(action: "login" | "register" | "logout", body?: unknown): Promise<T> {
  const res = await fetch(`/api/auth/${action}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message ?? "Something went wrong", data?.error?.details);
  return data as T;
}

/** First field-level message if the API returned validation details, else the general message. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    const first = e.details && Object.values(e.details).flat()[0];
    return first ? `${e.message}: ${first}` : e.message;
  }
  return "Something went wrong";
}
