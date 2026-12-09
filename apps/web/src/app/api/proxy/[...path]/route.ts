import { NextResponse, type NextRequest } from "next/server";
import { API_BASE, AT, RT, clearSession, refreshTokens, sameOrigin, setSession, type TokenPair } from "@/lib/session";

// Handled by /api/auth/* (they must set cookies), never forwarded blindly.
const BLOCKED = /^auth\/(login|register|refresh|logout)$/;
// Callable without a session (password reset flow only).
const PUBLIC = /^auth\/(forgot-password|reset-password)$/;
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-disposition", "cache-control", "content-length"];

async function handle(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const apiPath = path.map(encodeURIComponent).join("/");
  if (BLOCKED.test(apiPath)) return NextResponse.json({ error: { message: "Not found" } }, { status: 404 });

  const unsafe = !["GET", "HEAD"].includes(req.method);
  if (unsafe && !sameOrigin(req)) return NextResponse.json({ error: { message: "Forbidden" } }, { status: 403 });

  const body = unsafe ? await req.arrayBuffer() : undefined;
  const url = `${API_BASE}/${apiPath}${req.nextUrl.search}`;
  const send = (token?: string) =>
    fetch(url, {
      method: req.method,
      headers: {
        ...(req.headers.get("content-type") ? { "content-type": req.headers.get("content-type")! } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body && body.byteLength ? body : undefined,
      cache: "no-store",
    });

  const at = req.cookies.get(AT)?.value;
  const rt = req.cookies.get(RT)?.value;
  let renewed: TokenPair | null = null;
  let upstream: Response | null = null;
  try {
    if (at) upstream = await send(at);
    if ((!upstream || upstream.status === 401) && rt && !PUBLIC.test(apiPath)) {
      renewed = await refreshTokens(rt);
      if (renewed) upstream = await send(renewed.accessToken);
    }
    if (!upstream && PUBLIC.test(apiPath)) upstream = await send();
  } catch {
    return NextResponse.json({ error: { code: "unavailable", message: "The MediBox service is not reachable right now." } }, { status: 503 });
  }

  if (!upstream) {
    const res = NextResponse.json({ error: { code: "unauthorized", message: "Please sign in again" } }, { status: 401 });
    clearSession(res);
    return res;
  }
  const headers = new Headers();
  for (const h of FORWARD_RESPONSE_HEADERS) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  headers.set("cache-control", "private, no-store");
  const res = new NextResponse(upstream.status === 204 ? null : upstream.body, { status: upstream.status, headers });
  if (renewed) setSession(res, renewed);
  else if (upstream.status === 401 && rt) clearSession(res); // refresh was rejected → session is over
  return res;
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
