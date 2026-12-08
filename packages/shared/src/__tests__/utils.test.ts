import { describe, expect, it } from "vitest";
import {
  adherence,
  expandSchedules,
  expiryState,
  flagLabValue,
  formatDate,
  formatTaka,
  formatTime,
  normaliseBdPhone,
  parseReferenceRange,
  predictRefill,
  toBanglaDigits,
  zonedToUtc,
  type ScheduleLike,
} from "../utils";

const base: ScheduleLike = {
  id: "s1",
  medication_id: "m1",
  frequency: "daily",
  times: ["08:00", "20:00"],
  days_of_week: null,
  interval_days: null,
  start_date: "2026-12-01",
  end_date: null,
  timezone: "Asia/Dhaka",
  active: true,
};

describe("time zones", () => {
  it("converts Dhaka wall-clock to UTC (+06:00)", () => {
    expect(zonedToUtc("2026-12-08", "08:00", "Asia/Dhaka").toISOString()).toBe("2026-12-08T02:00:00.000Z");
  });
  it("handles DST zones", () => {
    // London is UTC+1 in July
    expect(zonedToUtc("2026-07-01", "09:00", "Europe/London").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedToUtc("2026-12-01", "09:00", "Europe/London").toISOString()).toBe("2026-12-01T09:00:00.000Z");
  });
});

describe("expandSchedules", () => {
  it("expands daily schedules", () => {
    const r = expandSchedules([base], "2026-12-08", "2026-12-09");
    expect(r).toHaveLength(4);
    expect(r[0]!.at.toISOString()).toBe("2026-12-08T02:00:00.000Z");
    expect(r[0]!.localTime).toBe("08:00");
  });
  it("honours start and end dates", () => {
    const r = expandSchedules([{ ...base, start_date: "2026-12-09", end_date: "2026-12-09" }], "2026-12-08", "2026-12-10");
    expect(r).toHaveLength(2);
  });
  it("specific days", () => {
    // 2026-12-07 is a Monday
    const r = expandSchedules([{ ...base, frequency: "specific_days", days_of_week: [1], times: ["09:00"] }], "2026-12-06", "2026-12-12");
    expect(r.map((d) => d.localDate)).toEqual(["2026-12-07"]);
  });
  it("interval days", () => {
    const r = expandSchedules([{ ...base, frequency: "interval", interval_days: 3, times: ["09:00"] }], "2026-12-01", "2026-12-07");
    expect(r.map((d) => d.localDate)).toEqual(["2026-12-01", "2026-12-04", "2026-12-07"]);
  });
  it("de-duplicates the same medication at the same instant", () => {
    const r = expandSchedules([base, { ...base, id: "s2" }], "2026-12-08", "2026-12-08");
    expect(r).toHaveLength(2);
  });
  it("skips inactive and as-needed schedules", () => {
    expect(expandSchedules([{ ...base, active: false }], "2026-12-08", "2026-12-08")).toHaveLength(0);
    expect(expandSchedules([{ ...base, frequency: "as_needed" }], "2026-12-08", "2026-12-08")).toHaveLength(0);
  });
});

describe("refill & expiry", () => {
  it("predicts run-out date", () => {
    const r = predictRefill(10, 1, [base], "2026-12-08");
    expect(r.dailyUsage).toBe(2);
    expect(r.daysRemaining).toBe(5);
    expect(r.runOutDate).toBe("2026-12-13");
    expect(r.needsRefill).toBe(true);
  });
  it("returns null when stock unknown", () => {
    expect(predictRefill(null, 1, [base], "2026-12-08").daysRemaining).toBeNull();
  });
  it("expiry states", () => {
    expect(expiryState("2026-12-01", "2026-12-08")).toBe("expired");
    expect(expiryState("2026-12-20", "2026-12-08")).toBe("expiring_soon");
    expect(expiryState("2027-12-20", "2026-12-08")).toBe("ok");
    expect(expiryState(null, "2026-12-08")).toBe("unknown");
  });
  it("adherence", () => {
    expect(adherence([{ status: "taken" }, { status: "missed" }])).toBe(50);
    expect(adherence([])).toBeNull();
  });
});

describe("lab helpers", () => {
  it("parses ranges", () => {
    expect(parseReferenceRange("70 - 110")).toEqual({ low: 70, high: 110 });
    expect(parseReferenceRange("< 200 mg/dL")).toEqual({ low: null, high: 200 });
    expect(parseReferenceRange("> 40")).toEqual({ low: 40, high: null });
    expect(parseReferenceRange("Negative")).toEqual({ low: null, high: null });
  });
  it("flags values", () => {
    expect(flagLabValue({ value: 90, refLow: 70, refHigh: 110 })).toBe("normal");
    expect(flagLabValue({ value: 120, refLow: 70, refHigh: 110 })).toBe("high");
    expect(flagLabValue({ value: 200, refLow: 70, refHigh: 110 })).toBe("critical_high");
    expect(flagLabValue({ value: 30, refLow: 70, refHigh: 110 })).toBe("critical_low");
    expect(flagLabValue({ value: null, refLow: 70, refHigh: 110 })).toBe("unknown");
  });
});

describe("formatting", () => {
  it("Bangla digits", () => {
    expect(toBanglaDigits("2026")).toBe("২০২৬");
  });
  it("dates", () => {
    expect(formatDate("2026-12-08", "en")).toBe("8 Dec 2026");
    expect(formatDate("2026-12-08", "bn")).toBe("৮ ডিসেম্বর ২০২৬");
  });
  it("times", () => {
    expect(formatTime("20:30", "en")).toBe("8:30 PM");
    expect(formatTime("08:00", "bn")).toBe("সকাল ৮:০০");
  });
  it("taka with lakh grouping", () => {
    expect(formatTaka(150000, "en")).toBe("৳1,50,000");
  });
  it("normalises BD phones", () => {
    expect(normaliseBdPhone("01712-345678")).toBe("+8801712345678");
    expect(normaliseBdPhone("+880 1712 345678")).toBe("+8801712345678");
    expect(normaliseBdPhone("০১৭১২৩৪৫৬৭৮")).toBe("+8801712345678");
    expect(normaliseBdPhone("12345")).toBeNull();
  });
});
