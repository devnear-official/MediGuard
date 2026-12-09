/**
 * Turns a USER-CONFIRMED prescription item into a *proposed* schedule. Nothing is saved here and
 * nothing is guessed: if the confirmed data does not define a schedule unambiguously, we return
 * `manual` with the reason and the user builds it themselves.
 */
export interface ConfirmedItem { medicineName: string; dosePattern?: string; frequencyText?: string; durationDays?: number; dose?: string }
export type Proposal =
  | { manual: false; frequency: "daily" | "as_needed"; times: string[]; doseAmount: number; durationDays: number | null; basis: string }
  | { manual: true; reason: string };

const FREQ: Record<string, string[]> = {
  OD: ["08:00"], QD: ["08:00"], BD: ["08:00", "20:00"], BID: ["08:00", "20:00"], TDS: ["08:00", "14:00", "21:00"], TID: ["08:00", "14:00", "21:00"],
  QID: ["08:00", "12:00", "17:00", "22:00"], HS: ["22:00"],
};
const SLOTS3 = ["08:00", "14:00", "21:00"];
const SLOTS4 = ["08:00", "13:00", "18:00", "22:00"];

export function proposeSchedule(item: ConfirmedItem): Proposal {
  const duration = item.durationDays ?? null;
  const pat = item.dosePattern?.trim();
  if (pat && /^\d+(\.\d+)?(\+\d+(\.\d+)?){2,3}$/.test(pat)) {
    const parts = pat.split("+").map(Number);
    const slots = parts.length === 3 ? SLOTS3 : SLOTS4;
    const active = parts.map((amt, i) => ({ amt, t: slots[i]! })).filter((x) => x.amt > 0);
    if (!active.length) return { manual: true, reason: "The dose pattern has no doses." };
    if (new Set(active.map((a) => a.amt)).size > 1) return { manual: true, reason: "Different amounts at different times — please set the schedule yourself." };
    return { manual: false, frequency: "daily", times: active.map((a) => a.t), doseAmount: active[0]!.amt, durationDays: duration, basis: `Dose pattern ${pat}` };
  }
  const code = item.frequencyText?.trim().toUpperCase().replace(/[^A-Z]/g, "");
  if (code === "SOS" || code === "PRN") return { manual: false, frequency: "as_needed", times: [], doseAmount: 1, durationDays: duration, basis: "As needed (SOS/PRN)" };
  if (code && FREQ[code]) return { manual: false, frequency: "daily", times: FREQ[code]!, doseAmount: 1, durationDays: duration, basis: `Frequency ${code}` };
  return { manual: true, reason: "No clear dose pattern or frequency was confirmed." };
}
