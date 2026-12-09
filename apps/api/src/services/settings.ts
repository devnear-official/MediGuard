import { SystemSetting } from "../models/platform";

/** Super-admin-controlled switches. Unknown keys are rejected; values are type-checked. */
export const SETTING_DEFAULTS = { registration_open: true, scan_enabled: true, maintenance_mode: false } as const;
export type SettingKey = keyof typeof SETTING_DEFAULTS;
export const isSettingKey = (k: string): k is SettingKey => k in SETTING_DEFAULTS;

let cache: { at: number; values: Record<string, unknown> } | null = null;
const TTL_MS = 5_000;

export async function allSettings(): Promise<Record<SettingKey, boolean>> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    const rows = await SystemSetting.find().lean();
    cache = { at: Date.now(), values: Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }
  const out = { ...SETTING_DEFAULTS } as Record<SettingKey, boolean>;
  for (const k of Object.keys(SETTING_DEFAULTS) as SettingKey[]) if (typeof cache.values[k] === "boolean") out[k] = cache.values[k] as boolean;
  return out;
}
export const getSetting = async (k: SettingKey) => (await allSettings())[k];

export async function setSetting(k: SettingKey, value: boolean, userId: string) {
  await SystemSetting.updateOne({ key: k }, { $set: { value, updatedBy: userId } }, { upsert: true });
  cache = null;
}
