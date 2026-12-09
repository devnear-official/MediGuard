import type { NextResponse } from "next/server";

/** Server-only helpers for the cookie session. Tokens never reach browser JavaScript. */
export const API_URL = process.env.API_URL ?? "http://localhost:4000";
export const API_BASE = `${API_URL.replace(/\/$/, "")}/api/v1`;
export const AT = "mb_at"; // short-lived access token
export const RT = "mb_rt"; // rotating refresh token
const secure = process.env.NODE_ENV === "production";

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export function setSession(res: NextResponse, t: TokenPair) {
  const base = { httpOnly: true, sameSite: "lax" as const, secure, path: "/" };
  res.cookies.set(AT, t.accessToken, { ...base, maxAge: t.expiresIn });
  res.cookies.set(RT, t.refreshToken, { ...base, maxAge: 30 * 24 * 3600 });
}

export function clearSession(res: NextResponse) {
  res.cookies.delete(AT);
  res.cookies.delete(RT);
}

/** Unsafe methods must come from this site (defence in depth on top of SameSite=Lax). */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Concurrent requests with an expired access token must share ONE refresh, otherwise the second
 * use of the (rotating) refresh token would be treated as token theft and end the session.
 */
const inflight = new Map<string, Promise<TokenPair | null>>();
export function refreshTokens(refreshToken: string): Promise<TokenPair | null> {
  let p = inflight.get(refreshToken);
  if (!p) {
    p = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    })
      .then(async (r) => (r.ok ? ((await r.json()) as TokenPair) : null))
      .catch(() => null)
      .finally(() => setTimeout(() => inflight.delete(refreshToken), 10_000));
    inflight.set(refreshToken, p);
  }
  return p;
}
