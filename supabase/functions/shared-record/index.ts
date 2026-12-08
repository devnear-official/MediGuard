// GET ?t=<token> → validates a record share link and redirects to a 5-minute signed URL.
// Public endpoint (no JWT): the token itself is the credential. Tokens are stored hashed,
// expire, have an access cap, and can be revoked by the owner. Every access is audited.
import { handler, json } from "../_shared/http.ts";
import { adminClient, RECORDS_BUCKET } from "../_shared/supabase.ts";

Deno.serve(handler("shared-record", ["GET"], async (req) => {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[a-f0-9]{48}$/.test(token)) return json(req, { error: "invalid_link" }, 404);

  const admin = adminClient();
  const { data, error } = await admin.rpc("resolve_record_share", { p_token: token });
  const rec = Array.isArray(data) ? data[0] : null;
  if (error || !rec?.storage_path) return json(req, { error: "link_expired_or_invalid" }, 404);

  const { data: signed } = await admin.storage.from(RECORDS_BUCKET).createSignedUrl(rec.storage_path, 300);
  if (!signed?.signedUrl) return json(req, { error: "file_unavailable" }, 404);

  if (new URL(req.url).searchParams.get("format") === "json") {
    return json(req, { title: rec.title, record_date: rec.record_date, mime_type: rec.mime_type, url: signed.signedUrl, expires_in: 300 });
  }
  return new Response(null, {
    status: 302,
    headers: { Location: signed.signedUrl, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}));
