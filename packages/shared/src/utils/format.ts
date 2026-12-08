import type { Language } from "../types/enums";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

/** Replace ASCII digits with Bangla digits. */
export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]!);
}

/** Replace Bangla digits with ASCII digits (for parsing user input). */
export function fromBanglaDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

export function formatNumber(n: number, lang: Language, maxFractionDigits = 1): string {
  const s = new Intl.NumberFormat("en-IN", { maximumFractionDigits: maxFractionDigits }).format(n);
  return lang === "bn" ? toBanglaDigits(s) : s;
}

/** Bangladeshi Taka. Uses the South-Asian lakh grouping (1,00,000). */
export function formatTaka(amount: number, lang: Language): string {
  const s = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount);
  return lang === "bn" ? `৳${toBanglaDigits(s)}` : `৳${s}`;
}

const BN_MONTHS = [
  "জানুয়ারি", "ফেব্রুয়ারি", "মার্চ", "এপ্রিল", "মে", "জুন",
  "জুলাই", "আগস্ট", "সেপ্টেম্বর", "অক্টোবর", "নভেম্বর", "ডিসেম্বর",
];
const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Format an ISO date (YYYY-MM-DD…) as "8 Dec 2026" / "৮ ডিসেম্বর ২০২৬". */
export function formatDate(iso: string, lang: Language): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return iso;
  return lang === "bn"
    ? `${toBanglaDigits(d)} ${BN_MONTHS[m - 1]} ${toBanglaDigits(y)}`
    : `${d} ${EN_MONTHS[m - 1]} ${y}`;
}

/** Format "HH:MM" (24h) as 12-hour time with a Bangla/English suffix. */
export function formatTime(hhmm: string, lang: Language): string {
  const [hRaw, m] = hhmm.split(":");
  const h = Number(hRaw);
  const h12 = h % 12 === 0 ? 12 : h % 12;
  if (lang === "bn") {
    const part = h < 5 ? "রাত" : h < 12 ? "সকাল" : h < 15 ? "দুপুর" : h < 18 ? "বিকাল" : h < 20 ? "সন্ধ্যা" : "রাত";
    return `${part} ${toBanglaDigits(h12)}:${toBanglaDigits(m ?? "00")}`;
  }
  return `${h12}:${m ?? "00"} ${h < 12 ? "AM" : "PM"}`;
}

/** Normalise a Bangladeshi mobile number to E.164 (+8801XXXXXXXXX) or null. */
export function normaliseBdPhone(raw: string): string | null {
  const digits = fromBanglaDigits(raw).replace(/[^0-9]/g, "");
  const local = digits.startsWith("880") ? digits.slice(3) : digits.startsWith("0") ? digits.slice(1) : digits;
  return /^1[3-9]\d{8}$/.test(local) ? `+880${local}` : null;
}

/** Initials for avatars. */
export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
