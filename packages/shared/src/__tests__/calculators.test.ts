import { describe, expect, it } from "vitest";
import {
  ageInMonths,
  bmi,
  bmr,
  calorieTarget,
  growthBand,
  idealBodyWeight,
  lmsZScore,
  pregnancyDueDate,
  tdee,
  waterIntakeMl,
} from "../calculators";

describe("bmi", () => {
  it("computes value and Asian category", () => {
    expect(bmi(70, 170)).toEqual({ bmi: 24.2, category: "overweight", scale: "asian" });
  });
  it("uses WHO cut-offs when asked", () => {
    expect(bmi(70, 170, "who").category).toBe("normal");
  });
  it("flags underweight and obese", () => {
    expect(bmi(45, 170).category).toBe("underweight");
    expect(bmi(85, 170).category).toBe("obese");
  });
  it("rejects invalid input", () => {
    expect(() => bmi(0, 170)).toThrow(RangeError);
    expect(() => bmi(70, Number.NaN)).toThrow(RangeError);
  });
});

describe("ideal body weight (Devine)", () => {
  it("matches the published formula", () => {
    // 175.26 cm = 69 in → 9 in over 5 ft
    expect(idealBodyWeight(175.26, "male")).toBeCloseTo(70.7, 1);
    expect(idealBodyWeight(175.26, "female")).toBeCloseTo(66.2, 1);
  });
  it("never goes below the base for short adults", () => {
    expect(idealBodyWeight(140, "female")).toBe(45.5);
  });
});

describe("BMR / TDEE / calories", () => {
  const input = { weightKg: 70, heightCm: 175, ageYears: 30, sex: "male" as const };
  it("Mifflin-St Jeor", () => {
    expect(bmr(input)).toBe(1649); // 700 + 1093.75 - 150 + 5
    expect(bmr({ ...input, sex: "female" })).toBe(1483);
  });
  it("applies activity factor", () => {
    expect(tdee(input, "moderate")).toBe(Math.round(1648.75 * 1.55));
  });
  it("respects the safety floor", () => {
    expect(calorieTarget({ weightKg: 40, heightCm: 145, ageYears: 70, sex: "female" }, "sedentary", "lose")).toBe(1200);
  });
});

describe("water intake", () => {
  it("rounds to 50 ml", () => {
    expect(waterIntakeMl(60)).toBe(2600);
    expect(waterIntakeMl(60, 1, false)).toBe(2600);
  });
});

describe("pregnancy due date", () => {
  it("applies Naegele's rule", () => {
    const r = pregnancyDueDate("2026-01-01", 28, "2026-03-01");
    expect(r.dueDate).toBe("2026-10-08");
    expect(r.gestationalWeeks).toBe(8);
    expect(r.gestationalDays).toBe(3);
    expect(r.trimester).toBe(1);
  });
  it("adjusts for cycle length", () => {
    expect(pregnancyDueDate("2026-01-01", 32, "2026-01-10").dueDate).toBe("2026-10-12");
  });
  it("rejects future LMP", () => {
    expect(() => pregnancyDueDate("2026-05-01", 28, "2026-03-01")).toThrow();
  });
});

describe("growth", () => {
  it("LMS z-score equals 0 at the median", () => {
    expect(lmsZScore(9.6, 0.1, 9.6, 0.11)).toBe(0);
  });
  it("handles L = 0 (log-normal)", () => {
    expect(lmsZScore(Math.E * 10, 0, 10, 1)).toBe(1);
  });
  it("bands", () => {
    expect(growthBand(-2.5)).toBe("low");
    expect(growthBand(0)).toBe("normal");
    expect(growthBand(3.5)).toBe("very_high");
  });
  it("age in months", () => {
    expect(ageInMonths("2025-01-15", "2026-01-14")).toBe(11);
    expect(ageInMonths("2025-01-15", "2026-01-15")).toBe(12);
  });
});
