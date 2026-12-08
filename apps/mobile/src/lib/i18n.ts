import { formatDate, formatNumber, formatTaka, formatTime, translate, type TranslationKey } from "@medibox/shared";
import { useCallback } from "react";
import { useAppStore } from "@/stores/app";

export type { TranslationKey };

/** Translation + locale-aware formatting for the current language. */
export function useT() {
  const lang = useAppStore((s) => s.language);
  const t = useCallback(
    (key: TranslationKey | (string & {}), vars?: Record<string, string | number>) => translate(lang, key, vars),
    [lang],
  );
  return {
    t,
    lang,
    date: (iso: string) => formatDate(iso, lang),
    time: (hhmm: string) => formatTime(hhmm, lang),
    num: (n: number, dp = 1) => formatNumber(n, lang, dp),
    taka: (n: number) => formatTaka(n, lang),
  };
}
