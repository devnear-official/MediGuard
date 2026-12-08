import { translate, zodFieldErrors } from "@medibox/shared";
import type { z } from "zod";

export interface ActionResult {
  ok: boolean;
  message?: string;
  errors?: Record<string, string>;
}

/** FormData → plain object; repeated keys become arrays, "on" checkboxes become booleans. */
export function formObject(fd: FormData, arrays: string[] = [], booleans: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of new Set(fd.keys())) {
    if (key.startsWith("$")) continue; // Next.js internal fields
    const all = fd.getAll(key).map((v) => (typeof v === "string" ? v : ""));
    out[key] = arrays.includes(key) ? all.filter(Boolean) : all[0];
  }
  for (const b of booleans) out[b] = fd.get(b) === "on" || fd.get(b) === "true";
  return out;
}

export function parseForm<S extends z.ZodTypeAny>(schema: S, data: unknown): { data?: z.output<S>; error?: ActionResult } {
  const r = schema.safeParse(data);
  if (r.success) return { data: r.data };
  const errors = Object.fromEntries(Object.entries(zodFieldErrors(r.error)).map(([k, v]) => [k, translate("en", v)]));
  return { error: { ok: false, message: "Please fix the highlighted fields.", errors } };
}

/** Maps Postgres/PostgREST errors to safe staff-facing messages. */
export function dbError(err: { code?: string; message?: string } | null): ActionResult {
  if (!err) return { ok: true };
  if (err.code === "42501") return { ok: false, message: "Your role is not allowed to do this (enforced by the database)." };
  if (err.code === "23505") return { ok: false, message: "A record with these details already exists." };
  if (err.code === "23514") return { ok: false, message: "Some values are not allowed (database check failed)." };
  return { ok: false, message: "Something went wrong. Please try again." };
}
