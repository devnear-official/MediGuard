import { NextResponse, type NextRequest } from "next/server";
import { API_BASE, RT, clearSession, sameOrigin, setSession, type TokenPair } from "@/lib/session";

/** Login / register / logout. The API's tokens are moved into httpOnly cookies here. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ action: string }> }) {
  const { action } = await ctx.params;
  if (!sameOrigin(req)) return NextResponse.json({ error: { message: "Forbidden" } }, { status: 403 });

  if (action === "logout") {
    const rt = req.cookies.get(RT)?.value;
    if (rt) {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      }).catch(() => undefined);
    }
    const res = NextResponse.json({ ok: true });
    clearSession(res);
    return res;
  }

  if (action !== "login" && action !== "register") return NextResponse.json({ error: { message: "Not found" } }, { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: { message: "Malformed request" } }, { status: 400 });
  }
  let upstream: Response;
  try {
    upstream = await fetch(`${API_BASE}/auth/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": req.headers.get("user-agent") ?? "", "x-forwarded-for": req.headers.get("x-forwarded-for") ?? "" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: { code: "unavailable", message: "The MediBox service is not reachable right now. Please try again shortly." } }, { status: 503 });
  }
  const data = await upstream.json().catch(() => ({}));
  if (!upstream.ok) return NextResponse.json(data, { status: upstream.status });

  const { accessToken, refreshToken, expiresIn, user } = data as TokenPair & { user: unknown };
  const res = NextResponse.json({ user }, { status: upstream.status });
  setSession(res, { accessToken, refreshToken, expiresIn });
  return res;
}
