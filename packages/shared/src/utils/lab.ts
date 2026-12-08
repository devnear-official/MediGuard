import type { LabFlag } from "../types/enums";

export interface LabValueInput {
  value: number | null;
  refLow: number | null;
  refHigh: number | null;
}

/**
 * Compare a numeric result with the reference range printed on the report.
 * "critical" is used only when the value is more than 50% outside the
 * range — it is a prompt to contact a doctor, not a diagnosis.
 */
export function flagLabValue({ value, refLow, refHigh }: LabValueInput): LabFlag {
  if (value === null || !Number.isFinite(value)) return "unknown";
  if (refLow === null && refHigh === null) return "unknown";
  if (refLow !== null && value < refLow) {
    return refLow > 0 && value < refLow * 0.5 ? "critical_low" : "low";
  }
  if (refHigh !== null && value > refHigh) {
    return refHigh > 0 && value > refHigh * 1.5 ? "critical_high" : "high";
  }
  return "normal";
}

/** Parse ranges like "70-110", "70 – 110", "< 200", "> 40", "up to 5.7". */
export function parseReferenceRange(text: string | null | undefined): { low: number | null; high: number | null } {
  if (!text) return { low: null, high: null };
  const t = text.replace(/,/g, "").trim();
  const range = t.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (range) return { low: Number(range[1]), high: Number(range[2]) };
  const lt = t.match(/(?:<|≤|<=|up to|upto|less than)\s*(-?\d+(?:\.\d+)?)/i);
  if (lt) return { low: null, high: Number(lt[1]) };
  const gt = t.match(/(?:>|≥|>=|more than|greater than)\s*(-?\d+(?:\.\d+)?)/i);
  if (gt) return { low: Number(gt[1]), high: null };
  return { low: null, high: null };
}

/** Normalise test names so the same test from different labs can be trended. */
export function normaliseTestName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
