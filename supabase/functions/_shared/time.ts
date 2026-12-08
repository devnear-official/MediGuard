// AUTO-COPIED from packages/shared/src/utils/time.ts by scripts/sync-shared.mjs — do not edit.
/** Time-zone helpers built on Intl only (no heavy date library). */

export const DEFAULT_TIMEZONE = "Asia/Dhaka";

/** Offset of `timeZone` from UTC at `instant`, in minutes (Dhaka → +360). */
export function tzOffsetMinutes(timeZone: string, instant: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, number> = {};
  for (const p of dtf.formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  const asUtc = Date.UTC(
    parts.year!,
    parts.month! - 1,
    parts.day!,
    parts.hour! % 24,
    parts.minute!,
    parts.second!,
  );
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / 60_000);
}

/** Convert a wall-clock date + time in `timeZone` to a UTC Date. */
export function zonedToUtc(dateIso: string, time: string, timeZone: string): Date {
  const [h, m] = time.split(":").map(Number);
  const [y, mo, d] = dateIso.split("-").map(Number);
  if ([h, m, y, mo, d].some((n) => n === undefined || Number.isNaN(n))) {
    throw new RangeError(`Invalid date/time ${dateIso} ${time}`);
  }
  const guess = new Date(Date.UTC(y!, mo! - 1, d!, h!, m!));
  // Two passes handle DST transitions correctly.
  let offset = tzOffsetMinutes(timeZone, guess);
  let result = new Date(guess.getTime() - offset * 60_000);
  const offset2 = tzOffsetMinutes(timeZone, result);
  if (offset2 !== offset) {
    offset = offset2;
    result = new Date(guess.getTime() - offset * 60_000);
  }
  return result;
}

/** The calendar date (YYYY-MM-DD) of `instant` as seen in `timeZone`. */
export function localDateIso(instant: Date, timeZone: string): string {
  const shifted = new Date(instant.getTime() + tzOffsetMinutes(timeZone, instant) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** Add whole days to an ISO date. */
export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function diffDaysIso(a: string, b: string): number {
  return Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() - new Date(`${a}T00:00:00Z`).getTime()) / 86_400_000,
  );
}

/** Day of week (0 = Sunday) for an ISO date. */
export function dayOfWeekIso(dateIso: string): number {
  return new Date(`${dateIso}T00:00:00Z`).getUTCDay();
}
