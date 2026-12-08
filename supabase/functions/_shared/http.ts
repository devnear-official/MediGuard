// HTTP helpers shared by all Edge Functions.

const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  // Native apps send no Origin; browsers must be on the allow-list.
  const allow = !origin ? "*" : ALLOWED_ORIGINS.includes(origin) ? origin : "null";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

export function json(req: Request, body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(req), ...extra },
  });
}

/** Wraps a handler with CORS preflight, method check, error mapping and request logging. */
export function handler(
  name: string,
  methods: string[],
  fn: (req: Request) => Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
    if (!methods.includes(req.method)) return json(req, { error: "method_not_allowed" }, 405);
    const started = Date.now();
    try {
      const res = await fn(req);
      console.log(JSON.stringify({ fn: name, status: res.status, ms: Date.now() - started }));
      return res;
    } catch (err) {
      if (err instanceof HttpError) {
        console.warn(JSON.stringify({ fn: name, status: err.status, code: err.code, ms: Date.now() - started }));
        return json(req, { error: err.code, message: err.message }, err.status);
      }
      // Never leak internals (or medical content) in errors/logs.
      console.error(JSON.stringify({ fn: name, status: 500, error: (err as Error)?.name ?? "Error", ms: Date.now() - started }));
      return json(req, { error: "internal_error" }, 500);
    }
  };
}

export async function readJson<T>(req: Request, parse: (v: unknown) => T, maxBytes = 64 * 1024): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "payload_too_large");
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > maxBytes) throw new HttpError(413, "payload_too_large");
    body = JSON.parse(text);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "invalid_json");
  }
  try {
    return parse(body);
  } catch {
    throw new HttpError(400, "invalid_request");
  }
}

export function requireEnv(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new HttpError(503, "not_configured", `${name} is not configured`);
  return v;
}
