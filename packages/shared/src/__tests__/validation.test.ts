import { describe, expect, it } from "vitest";
import {
  dosePatternToTimes,
  healthMetricSchema,
  prescriptionExtractionSchema,
  scheduleSchema,
  signUpSchema,
  zodFieldErrors,
} from "../validation";

const uuid = "4b0c8f56-1f0e-4a8e-9a3f-2a0d2f1b7c11";

describe("signUpSchema", () => {
  it("accepts valid input and lowercases email", () => {
    const r = signUpSchema.parse({
      fullName: "Rahima Begum",
      email: "Rahima@Example.com ",
      password: "secret123",
      confirmPassword: "secret123",
      acceptTerms: true,
    });
    expect(r.email).toBe("rahima@example.com");
  });
  it("returns i18n keys as messages", () => {
    const r = signUpSchema.safeParse({
      fullName: "R",
      email: "bad",
      password: "short",
      confirmPassword: "x",
      acceptTerms: false,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const errs = zodFieldErrors(r.error);
      expect(errs.email).toBe("validation.email");
      expect(errs.password).toBe("validation.passwordLength");
      expect(errs.acceptTerms).toBe("validation.acceptTerms");
    }
  });
});

describe("healthMetricSchema", () => {
  const ok = {
    family_member_id: uuid,
    metric_type: "blood_pressure",
    value: "১২০",
    value2: 80,
    measured_at: "2026-12-08T09:00:00+06:00",
  };
  it("parses Bangla digits", () => {
    expect(healthMetricSchema.parse(ok).value).toBe(120);
  });
  it("requires diastolic < systolic", () => {
    expect(healthMetricSchema.safeParse({ ...ok, value2: 130 }).success).toBe(false);
  });
  it("rejects implausible values", () => {
    expect(healthMetricSchema.safeParse({ ...ok, metric_type: "spo2", value: 150, value2: undefined }).success).toBe(false);
  });
});

describe("scheduleSchema", () => {
  it("requires times for daily", () => {
    expect(scheduleSchema.safeParse({ frequency: "daily", times: [] }).success).toBe(false);
  });
  it("rejects duplicate times", () => {
    expect(scheduleSchema.safeParse({ frequency: "daily", times: ["08:00", "08:00"] }).success).toBe(false);
  });
  it("requires days for specific_days", () => {
    expect(scheduleSchema.safeParse({ frequency: "specific_days", times: ["08:00"] }).success).toBe(false);
  });
});

describe("dosePatternToTimes", () => {
  it("maps 1+0+1 to morning and night", () => {
    expect(dosePatternToTimes("1+0+1")).toEqual(["08:00", "21:00"]);
    expect(dosePatternToTimes("1+1+1")).toEqual(["08:00", "14:00", "21:00"]);
    expect(dosePatternToTimes("0+0+1")).toEqual(["21:00"]);
  });
});

describe("AI output schema", () => {
  it("rejects malformed AI output", () => {
    expect(prescriptionExtractionSchema.safeParse({ is_prescription: true, items: "x" }).success).toBe(false);
  });
  it("accepts well-formed output", () => {
    const r = prescriptionExtractionSchema.safeParse({
      is_prescription: true,
      doctor_name: null,
      doctor_specialty: null,
      chamber: null,
      issued_date: "2026-12-01",
      patient_name: null,
      items: [
        {
          medicine_name: "Napa",
          strength: "500 mg",
          dosage_form: "tablet",
          dose_pattern: "1+0+1",
          frequency_text: null,
          timing: "after_meal",
          duration_days: 5,
          instructions: null,
          confidence: 0.82,
        },
      ],
      advice: null,
      follow_up: null,
      unreadable_notes: null,
      overall_confidence: 0.8,
    });
    expect(r.success).toBe(true);
  });
});
