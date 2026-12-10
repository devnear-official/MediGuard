import { z } from "zod";
import { SystemSetting } from "../models/platform";

/**
 * Super-admin-controlled switches. Unknown keys are rejected and every value is validated against its own schema.
 * No secret ever lives here: the Gemini API key exists only in the engine's environment.
 */
export const OCR_MODES = ["native", "smart", "full"] as const;
const DEFS = {
  registration_open: { default: true, schema: z.boolean() },
  scan_enabled: { default: true, schema: z.boolean() },
  maintenance_mode: { default: false, schema: z.boolean() },
  /** Master switch for sending documents to Gemini. Off by default: native OCR only. */
  gemini_enabled: { default: false, schema: z.boolean() },
  /** native = never Gemini · smart = only when native is doubtful · full = always cross-check (both still need the user's consent). */
  ocr_mode: { default: "native" as (typeof OCR_MODES)[number], schema: z.enum(OCR_MODES) },
  /** Max scans per UTC day that may use Gemini (0 = no Gemini). Protects cost and privacy exposure. */
  gemini_daily_limit: { default: 200, schema: z.number().int().min(0).max(100_000) },
} as const;

export type SettingKey = keyof typeof DEFS;
export type SettingValues = { [K in SettingKey]: z.infer<(typeof DEFS)[K]["schema"]> };
export const SETTING_DEFAULTS = Object.fromEntries(Object.entries(DEFS).map(([k, d]) => [k, d.default])) as SettingValues;
export const isSettingKey = (k: string): k is SettingKey => Object.prototype.hasOwnProperty.call(DEFS, k);
export const validateSetting = (k: SettingKey, v: unknown) => DEFS[k].schema.safeParse(v);

let cache: { at: number; values: Record<string, unknown> } | null = null;
const TTL_MS = 5_000;

export async function allSettings(): Promise<SettingValues> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const rows = await SystemSetting.find().lean();
    cache = { at: Date.now(), values: Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }
  const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
  for (const k of Object.keys(DEFS) as SettingKey[]) {
    const parsed = DEFS[k].schema.safeParse(cache.values[k]);
    if (parsed.success) out[k] = parsed.data; // a corrupt stored value falls back to the safe default
  }
  return out as SettingValues;
}
export const getSetting = async <K extends SettingKey>(k: K): Promise<SettingValues[K]> => (await allSettings())[k];

export async function setSetting(k: SettingKey, value: unknown, userId: string) {
  const parsed = validateSetting(k, value);
  if (!parsed.success) throw new Error(`Invalid value for ${k}`);
  await SystemSetting.updateOne({ key: k }, { $set: { value: parsed.data, updatedBy: userId } }, { upsert: true });
  cache = null;
}

/** Drops the in-memory cache (tests, and after bulk changes). */
export const resetSettingsCache = () => { cache = null; };
