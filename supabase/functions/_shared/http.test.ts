// Run: deno test --allow-env supabase/functions
import { deepStrictEqual as assertEquals, rejects } from "node:assert/strict";
const assertRejects = (fn: () => Promise<unknown>, cls: new (...a: never[]) => Error) => rejects(fn, cls);
import { handler, HttpError, readJson } from "./http.ts";
import { assistantSystem, LAB_EXPLAIN_SYSTEM, PRESCRIPTION_OCR_SYSTEM } from "./prompts.ts";
import { prescriptionExtractionSchema } from "./ai-schemas.ts";

Deno.test("handler answers CORS preflight and rejects wrong methods", async () => {
  const h = handler("t", ["POST"], () => Promise.resolve(new Response("ok")));
  assertEquals((await h(new Request("http://x", { method: "OPTIONS" }))).status, 200);
  assertEquals((await h(new Request("http://x", { method: "GET" }))).status, 405);
});

Deno.test("handler maps HttpError and hides unexpected errors", async () => {
  const a = handler("t", ["POST"], () => Promise.reject(new HttpError(403, "forbidden")));
  const r1 = await a(new Request("http://x", { method: "POST" }));
  assertEquals(r1.status, 403);
  assertEquals((await r1.json()).error, "forbidden");
  const b = handler("t", ["POST"], () => Promise.reject(new Error("db password is hunter2")));
  const r2 = await b(new Request("http://x", { method: "POST" }));
  assertEquals(r2.status, 500);
  assertEquals(await r2.json(), { error: "internal_error" });
});

Deno.test("readJson validates and limits size", async () => {
  const parse = (v: unknown) => { if (typeof (v as { a?: unknown }).a !== "number") throw new Error(); return v; };
  assertEquals(await readJson(new Request("http://x", { method: "POST", body: '{"a":1}' }), parse), { a: 1 });
  await assertRejects(() => readJson(new Request("http://x", { method: "POST", body: "{bad" }), parse), HttpError);
  await assertRejects(() => readJson(new Request("http://x", { method: "POST", body: '{"a":"x"}' }), parse), HttpError);
  await assertRejects(() => readJson(new Request("http://x", { method: "POST", body: JSON.stringify({ a: "x".repeat(70000) }) }), parse, 1000), HttpError);
});

Deno.test("prompts carry the medical safety rules", () => {
  for (const p of [LAB_EXPLAIN_SYSTEM, assistantSystem("bn", null)]) {
    assertEquals(p.includes("Never diagnose"), true);
    assertEquals(p.includes("999"), true);
  }
  assertEquals(PRESCRIPTION_OCR_SYSTEM.includes("DO NOT guess"), true);
});

Deno.test("AI output schema rejects hallucinated shapes", () => {
  assertEquals(prescriptionExtractionSchema.safeParse({ is_prescription: true, items: [{ medicine_name: "" }] }).success, false);
});
