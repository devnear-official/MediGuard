/**
 * Health calculators. All formulas are standard, published, population-level
 * estimates. They are educational tools, not diagnoses — the UI must say so.
 *
 * References:
 * - BMI categories: WHO; Asian cut-offs from WHO Expert Consultation, Lancet 2004;363:157-63.
 * - IBW: Devine (1974).
 * - BMR: Mifflin-St Jeor (1990).
 * - TDEE activity factors: commonly used FAO/WHO/UNU-derived multipliers.
 * - Due date: Naegele's rule (LMP + 280 days, adjusted for cycle length).
 */

import type { Sex } from "../types/enums";

const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;

function assertPositive(name: string, value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive number`);
  }
}

// ---------------------------------------------------------------- BMI
export type BmiCategory = "underweight" | "normal" | "overweight" | "obese";
export interface BmiResult {
  bmi: number;
  category: BmiCategory;
  /** Which cut-off set was used. */
  scale: "asian" | "who";
}

/**
 * Body-mass index. Defaults to the WHO Asian cut-offs, which are the
 * appropriate public-health thresholds for a Bangladeshi population.
 */
export function bmi(weightKg: number, heightCm: number, scale: "asian" | "who" = "asian"): BmiResult {
  assertPositive("weightKg", weightKg);
  assertPositive("heightCm", heightCm);
  const m = heightCm / 100;
  const value = weightKg / (m * m);
  const [over, obese] = scale === "asian" ? [23, 27.5] : [25, 30];
  let category: BmiCategory = "normal";
  if (value < 18.5) category = "underweight";
  else if (value >= obese) category = "obese";
  else if (value >= over) category = "overweight";
  return { bmi: round(value), category, scale };
}

// ---------------------------------------------------------------- IBW
/** Ideal body weight (Devine). Only valid for adults ≥ 152.4 cm (5 ft). */
export function idealBodyWeight(heightCm: number, sex: Extract<Sex, "male" | "female">): number {
  assertPositive("heightCm", heightCm);
  const inchesOver5ft = Math.max(0, heightCm / 2.54 - 60);
  const base = sex === "male" ? 50 : 45.5;
  return round(base + 2.3 * inchesOver5ft);
}

// ---------------------------------------------------------------- BMR / TDEE
export interface BmrInput {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  sex: Extract<Sex, "male" | "female">;
}

/** Basal metabolic rate in kcal/day (Mifflin-St Jeor). */
export function bmr({ weightKg, heightCm, ageYears, sex }: BmrInput): number {
  assertPositive("weightKg", weightKg);
  assertPositive("heightCm", heightCm);
  assertPositive("ageYears", ageYears);
  const s = sex === "male" ? 5 : -161;
  return Math.round(10 * weightKg + 6.25 * heightCm - 5 * ageYears + s);
}

export const ACTIVITY_FACTORS = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
} as const;
export type ActivityLevel = keyof typeof ACTIVITY_FACTORS;

/** Total daily energy expenditure in kcal/day. */
export function tdee(input: BmrInput, activity: ActivityLevel): number {
  return Math.round(bmr(input) * ACTIVITY_FACTORS[activity]);
}

export type WeightGoal = "lose" | "maintain" | "gain";
/**
 * Daily calorie estimate for a goal. Uses a ±500 kcal/day adjustment
 * (~0.5 kg/week) and never suggests below a 1200/1500 kcal safety floor.
 */
export function calorieTarget(input: BmrInput, activity: ActivityLevel, goal: WeightGoal): number {
  const base = tdee(input, activity);
  const adjusted = goal === "lose" ? base - 500 : goal === "gain" ? base + 500 : base;
  const floor = input.sex === "male" ? 1500 : 1200;
  return Math.max(floor, adjusted);
}

// ---------------------------------------------------------------- Water
/**
 * Rough daily water intake estimate: ~35 ml per kg body weight, plus
 * ~500 ml per hour of exercise and ~500 ml extra in hot weather.
 * People with heart or kidney disease must follow their doctor's limit.
 */
export function waterIntakeMl(weightKg: number, exerciseHours = 0, hotClimate = true): number {
  assertPositive("weightKg", weightKg);
  const ml = weightKg * 35 + Math.max(0, exerciseHours) * 500 + (hotClimate ? 500 : 0);
  return Math.round(ml / 50) * 50;
}

// ---------------------------------------------------------------- Pregnancy
export interface DueDateResult {
  dueDate: string; // ISO date (YYYY-MM-DD)
  gestationalWeeks: number;
  gestationalDays: number;
  trimester: 1 | 2 | 3;
}

function toUtcDate(iso: string): Date {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new RangeError("Invalid date");
  return d;
}

/** Naegele's rule, adjusted for cycle length (default 28 days). */
export function pregnancyDueDate(lmpIso: string, cycleLengthDays = 28, todayIso?: string): DueDateResult {
  if (cycleLengthDays < 21 || cycleLengthDays > 45) throw new RangeError("Cycle length must be 21–45 days");
  const lmp = toUtcDate(lmpIso);
  const today = todayIso ? toUtcDate(todayIso) : toUtcDate(new Date().toISOString().slice(0, 10));
  if (lmp > today) throw new RangeError("LMP cannot be in the future");
  const DAY = 86_400_000;
  const due = new Date(lmp.getTime() + (280 + (cycleLengthDays - 28)) * DAY);
  const elapsed = Math.floor((today.getTime() - lmp.getTime()) / DAY);
  if (elapsed > 44 * 7) throw new RangeError("LMP is too far in the past");
  const weeks = Math.floor(elapsed / 7);
  return {
    dueDate: due.toISOString().slice(0, 10),
    gestationalWeeks: weeks,
    gestationalDays: elapsed % 7,
    trimester: weeks < 14 ? 1 : weeks < 28 ? 2 : 3,
  };
}

// ---------------------------------------------------------------- Child growth
/**
 * WHO Child Growth Standards use the LMS method. MediBox does not ship
 * reference tables inside the app bundle; they are loaded from the
 * `growth_reference` table (imported from the official WHO files — see
 * docs/DATABASE_SCHEMA.md). This function computes the z-score given the
 * L, M and S parameters for the child's age and sex.
 */
export function lmsZScore(value: number, L: number, M: number, S: number): number {
  assertPositive("value", value);
  assertPositive("M", M);
  assertPositive("S", S);
  const z = L === 0 ? Math.log(value / M) / S : ((value / M) ** L - 1) / (L * S);
  return round(z, 2);
}

export type GrowthBand = "severely_low" | "low" | "normal" | "high" | "very_high";
/** WHO interpretation bands for z-scores. */
export function growthBand(z: number): GrowthBand {
  if (z < -3) return "severely_low";
  if (z < -2) return "low";
  if (z <= 2) return "normal";
  if (z <= 3) return "high";
  return "very_high";
}

/** Age in completed months between two ISO dates. */
export function ageInMonths(dobIso: string, atIso: string): number {
  const a = toUtcDate(dobIso);
  const b = toUtcDate(atIso);
  let months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  if (b.getUTCDate() < a.getUTCDate()) months -= 1;
  return Math.max(0, months);
}

/** Age in whole years. */
export function ageInYears(dobIso: string, atIso = new Date().toISOString().slice(0, 10)): number {
  return Math.floor(ageInMonths(dobIso, atIso) / 12);
}
