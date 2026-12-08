// AUTO-COPIED from packages/shared/src/utils/medication.ts by scripts/sync-shared.mjs — do not edit.
type ScheduleFrequency = "daily" | "specific_days" | "interval" | "as_needed";
import { addDaysIso, dayOfWeekIso, diffDaysIso, zonedToUtc } from "./time.ts";

export interface ScheduleLike {
  id: string;
  medication_id: string;
  frequency: ScheduleFrequency;
  /** Wall-clock times "HH:MM" in the schedule's time zone. */
  times: string[];
  /** 0 = Sunday … 6 = Saturday. Used when frequency = specific_days. */
  days_of_week: number[] | null;
  /** Used when frequency = interval (e.g. every 2 days). */
  interval_days: number | null;
  start_date: string;
  end_date: string | null;
  timezone: string;
  active: boolean;
}

export interface DoseOccurrence {
  scheduleId: string;
  medicationId: string;
  /** UTC instant of the dose. */
  at: Date;
  /** Local date (YYYY-MM-DD) in the schedule's time zone. */
  localDate: string;
  /** Local time "HH:MM". */
  localTime: string;
}

function occursOn(s: ScheduleLike, dateIso: string): boolean {
  if (dateIso < s.start_date) return false;
  if (s.end_date && dateIso > s.end_date) return false;
  switch (s.frequency) {
    case "daily":
      return true;
    case "specific_days":
      return (s.days_of_week ?? []).includes(dayOfWeekIso(dateIso));
    case "interval": {
      const n = Math.max(1, s.interval_days ?? 1);
      return diffDaysIso(s.start_date, dateIso) % n === 0;
    }
    case "as_needed":
      return false;
  }
}

/**
 * Expand schedules into concrete dose instants for local dates
 * [fromDate, toDate] inclusive. Results are sorted and de-duplicated
 * (same medication at the same instant only appears once).
 */
export function expandSchedules(
  schedules: ScheduleLike[],
  fromDate: string,
  toDate: string,
): DoseOccurrence[] {
  const out = new Map<string, DoseOccurrence>();
  const span = diffDaysIso(fromDate, toDate);
  if (span < 0) return [];
  for (const s of schedules) {
    if (!s.active) continue;
    for (let i = 0; i <= span; i++) {
      const date = addDaysIso(fromDate, i);
      if (!occursOn(s, date)) continue;
      for (const t of s.times) {
        const at = zonedToUtc(date, t, s.timezone);
        const key = `${s.medication_id}|${at.toISOString()}`;
        if (!out.has(key)) {
          out.set(key, {
            scheduleId: s.id,
            medicationId: s.medication_id,
            at,
            localDate: date,
            localTime: t.slice(0, 5),
          });
        }
      }
    }
  }
  return [...out.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Average doses per day implied by a schedule (for refill prediction). */
export function dosesPerDay(s: ScheduleLike): number {
  if (!s.active) return 0;
  const perDay = s.times.length;
  switch (s.frequency) {
    case "daily":
      return perDay;
    case "specific_days":
      return (perDay * (s.days_of_week?.length ?? 0)) / 7;
    case "interval":
      return perDay / Math.max(1, s.interval_days ?? 1);
    case "as_needed":
      return 0;
  }
}

export interface RefillPrediction {
  /** Units consumed per day across all schedules. */
  dailyUsage: number;
  /** Whole days of supply left, or null when usage is zero/unknown. */
  daysRemaining: number | null;
  /** ISO date the stock is expected to run out, or null. */
  runOutDate: string | null;
  needsRefill: boolean;
}

/**
 * Predict when a medicine runs out.
 * @param stock units on hand (tablets, ml, …)
 * @param doseAmount units consumed per dose
 * @param thresholdDays warn when fewer than this many days remain
 */
export function predictRefill(
  stock: number | null,
  doseAmount: number,
  schedules: ScheduleLike[],
  todayIso: string,
  thresholdDays = 5,
): RefillPrediction {
  const dailyUsage = schedules.reduce((sum, s) => sum + dosesPerDay(s), 0) * doseAmount;
  if (stock === null || dailyUsage <= 0) {
    return { dailyUsage, daysRemaining: null, runOutDate: null, needsRefill: false };
  }
  const daysRemaining = Math.floor(Math.max(0, stock) / dailyUsage);
  return {
    dailyUsage: Math.round(dailyUsage * 100) / 100,
    daysRemaining,
    runOutDate: addDaysIso(todayIso, daysRemaining),
    needsRefill: daysRemaining <= thresholdDays,
  };
}

export type ExpiryState = "expired" | "expiring_soon" | "ok" | "unknown";
export function expiryState(expiryIso: string | null, todayIso: string, soonDays = 30): ExpiryState {
  if (!expiryIso) return "unknown";
  const d = diffDaysIso(todayIso, expiryIso);
  if (d < 0) return "expired";
  if (d <= soonDays) return "expiring_soon";
  return "ok";
}

/** Adherence percentage from logged statuses (missed counts against). */
export function adherence(logs: { status: "taken" | "skipped" | "missed" }[]): number | null {
  if (logs.length === 0) return null;
  const taken = logs.filter((l) => l.status === "taken").length;
  return Math.round((taken / logs.length) * 100);
}
