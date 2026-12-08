import type { Language } from "../types/enums";
import { toBanglaDigits } from "../utils/format";
import { bn } from "./bn";
import { en, type Dictionary } from "./en";

export { bn, en };
export type { Dictionary };

type Join<K, P> = K extends string ? (P extends string ? `${K}.${P}` : never) : never;
type Leaves<T> = { [K in keyof T]: T[K] extends string ? K & string : Join<K, Leaves<T[K]>> }[keyof T];

/** Every valid translation key, e.g. "auth.signIn" — typos fail type-checking. */
export type TranslationKey = Leaves<typeof en>;

export const dictionaries: Record<Language, Dictionary> = { bn, en };

function lookup(dict: unknown, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in node) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === "string" ? node : undefined;
}

/**
 * Translate a key with {placeholder} interpolation. Numbers are rendered with Bangla
 * digits in Bangla. Unknown keys (e.g. from a newer server) fall back to English, then the key.
 */
export function translate(
  lang: Language,
  key: TranslationKey | (string & {}),
  vars?: Record<string, string | number>,
): string {
  const template = lookup(dictionaries[lang], key) ?? lookup(en, key) ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) return `{${name}}`;
    return lang === "bn" && typeof v === "number" ? toBanglaDigits(v) : String(v);
  });
}

/** Check that every key in `en` exists in `other` (used by tests). */
export function missingKeys(other: unknown, base: unknown = en, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(base as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const o = (other as Record<string, unknown> | undefined)?.[k];
    if (typeof v === "string") {
      if (typeof o !== "string" || !o.trim()) out.push(path);
    } else out.push(...missingKeys(o, v, path));
  }
  return out;
}
