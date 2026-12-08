import { z } from "zod";
import {
  ALLERGEN_TYPES,
  ALLERGY_SEVERITIES,
  APPOINTMENT_STATUSES,
  ARTICLE_STATUSES,
  BLOOD_GROUPS,
  CAREGIVER_ACCESS_LEVELS,
  CONDITION_KINDS,
  EXPENSE_CATEGORIES,
  FACILITY_TYPES,
  LANGUAGES,
  MEDICATION_STATUSES,
  METRIC_TYPES,
  RECORD_TYPES,
  RELATIONSHIP_TYPES,
  SCHEDULE_FREQUENCIES,
  SEXES,
} from "../types/enums";
import { fromBanglaDigits, normaliseBdPhone } from "../utils/format";

export * from "./ai";

/**
 * Validation messages are i18n keys (see i18n/en.ts → "validation.*"),
 * so the same schema produces Bangla or English errors in the UI.
 */

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "validation.date")
  .refine((s) => !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()), "validation.date");

const pastOrToday = isoDate.refine(
  (s) => s <= new Date().toISOString().slice(0, 10),
  "validation.notFuture",
);

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "validation.time");

/** Accepts Bangla digits as well as ASCII digits. */
const numeric = (min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === "string" ? Number(fromBanglaDigits(v).trim() || NaN) : v),
    z.number({ invalid_type_error: "validation.number" }).min(min, "validation.range").max(max, "validation.range"),
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, "validation.tooLong")
    .optional()
    .transform((v) => (v === "" ? undefined : v));

export const bdPhoneSchema = z
  .string()
  .transform((v, ctx) => {
    const p = normaliseBdPhone(v);
    if (!p) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "validation.phone" });
      return z.NEVER;
    }
    return p;
  });

// ------------------------------------------------------------------ auth
export const passwordSchema = z
  .string()
  .min(8, "validation.passwordLength")
  .max(72, "validation.tooLong")
  .regex(/[A-Za-z]/, "validation.passwordLetter")
  .regex(/[0-9]/, "validation.passwordNumber");

export const signInSchema = z.object({
  email: z.string().trim().toLowerCase().email("validation.email"),
  password: z.string().min(1, "validation.required"),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    fullName: z.string().trim().min(2, "validation.required").max(100, "validation.tooLong"),
    email: z.string().trim().toLowerCase().email("validation.email"),
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, { errorMap: () => ({ message: "validation.acceptTerms" }) }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "validation.passwordMatch",
  });
export type SignUpInput = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email("validation.email"),
});

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "validation.passwordMatch",
  });

export const profileSchema = z.object({
  full_name: z.string().trim().min(2, "validation.required").max(100, "validation.tooLong"),
  phone: bdPhoneSchema.optional().or(z.literal("").transform(() => undefined)),
  preferred_language: z.enum(LANGUAGES),
  timezone: z.string().min(1).max(64),
});

// ------------------------------------------------------------------ family
export const familyMemberSchema = z.object({
  full_name: z.string().trim().min(2, "validation.required").max(100, "validation.tooLong"),
  relationship: z.enum(RELATIONSHIP_TYPES),
  date_of_birth: pastOrToday.optional(),
  sex: z.enum(SEXES).default("unspecified"),
  blood_group: z.enum(BLOOD_GROUPS).optional(),
  height_cm: numeric(30, 250).optional(),
  notes: optionalText(1000),
});
export type FamilyMemberInput = z.infer<typeof familyMemberSchema>;

export const caregiverInviteSchema = z.object({
  family_member_id: z.string().uuid(),
  invite_email: z.string().trim().toLowerCase().email("validation.email"),
  access_level: z.enum(CAREGIVER_ACCESS_LEVELS),
  expires_at: z.string().datetime().optional(),
});

// ------------------------------------------------------------------ records
export const medicalRecordSchema = z.object({
  family_member_id: z.string().uuid(),
  record_type: z.enum(RECORD_TYPES),
  title: z.string().trim().min(1, "validation.required").max(200, "validation.tooLong"),
  description: optionalText(2000),
  record_date: pastOrToday,
  provider_name: optionalText(200),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  in_offline_wallet: z.boolean().default(false),
});
export type MedicalRecordInput = z.infer<typeof medicalRecordSchema>;

export const allergySchema = z.object({
  family_member_id: z.string().uuid(),
  allergen: z.string().trim().min(1, "validation.required").max(120, "validation.tooLong"),
  allergen_type: z.enum(ALLERGEN_TYPES),
  reaction: optionalText(500),
  severity: z.enum(ALLERGY_SEVERITIES),
  noted_date: pastOrToday.optional(),
});
export type AllergyInput = z.infer<typeof allergySchema>;

export const conditionSchema = z
  .object({
    family_member_id: z.string().uuid(),
    name: z.string().trim().min(1, "validation.required").max(200, "validation.tooLong"),
    kind: z.enum(CONDITION_KINDS),
    diagnosed_date: pastOrToday.optional(),
    resolved_date: pastOrToday.optional(),
    is_active: z.boolean().default(true),
    notes: optionalText(2000),
  })
  .refine((d) => !d.diagnosed_date || !d.resolved_date || d.resolved_date >= d.diagnosed_date, {
    path: ["resolved_date"],
    message: "validation.dateOrder",
  });
export type ConditionInput = z.infer<typeof conditionSchema>;

export const doctorVisitSchema = z.object({
  family_member_id: z.string().uuid(),
  doctor_name: z.string().trim().min(1, "validation.required").max(120),
  specialty: optionalText(120),
  facility_name: optionalText(200),
  visit_date: isoDate,
  reason: optionalText(1000),
  notes: optionalText(4000),
  follow_up_date: isoDate.optional(),
  fee: numeric(0, 1_000_000).optional(),
});
export type DoctorVisitInput = z.infer<typeof doctorVisitSchema>;

// ------------------------------------------------------------------ prescriptions
export const prescriptionItemSchema = z.object({
  medicine_name: z.string().trim().min(1, "validation.required").max(200),
  catalog_id: z.string().uuid().nullable().optional(),
  strength: optionalText(60),
  dosage_form: optionalText(60),
  dose: optionalText(60),
  frequency_text: optionalText(120),
  /** Bangladeshi prescription shorthand, e.g. "1+0+1". */
  dose_pattern: z
    .string()
    .regex(/^\d+(\.\d+)?(\+\d+(\.\d+)?){2,3}$/, "validation.dosePattern")
    .optional()
    .or(z.literal("").transform(() => undefined)),
  timing: z.enum(["before_meal", "after_meal", "with_meal", "any"]).optional(),
  duration_days: numeric(1, 3650).optional(),
  instructions: optionalText(500),
});
export type PrescriptionItemInput = z.infer<typeof prescriptionItemSchema>;

export const prescriptionConfirmSchema = z.object({
  prescription_id: z.string().uuid(),
  doctor_name: optionalText(120),
  issued_date: pastOrToday.optional(),
  items: z.array(prescriptionItemSchema).min(1, "validation.atLeastOne").max(30),
});
export type PrescriptionConfirmInput = z.infer<typeof prescriptionConfirmSchema>;

// ------------------------------------------------------------------ medications
export const medicationSchema = z
  .object({
    family_member_id: z.string().uuid(),
    name: z.string().trim().min(1, "validation.required").max(200),
    catalog_id: z.string().uuid().nullable().optional(),
    strength: optionalText(60),
    dosage_form: optionalText(60),
    dose_amount: numeric(0.01, 1000),
    dose_unit: z.string().trim().min(1).max(30).default("tablet"),
    instructions: optionalText(500),
    start_date: isoDate,
    end_date: isoDate.optional(),
    stock_quantity: numeric(0, 100_000).optional(),
    refill_threshold_days: numeric(0, 90).default(5),
    expiry_date: isoDate.optional(),
  })
  .refine((d) => !d.end_date || d.end_date >= d.start_date, {
    path: ["end_date"],
    message: "validation.dateOrder",
  });
export type MedicationInput = z.infer<typeof medicationSchema>;

export const scheduleSchema = z
  .object({
    frequency: z.enum(SCHEDULE_FREQUENCIES),
    times: z.array(hhmm).max(8),
    days_of_week: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    interval_days: numeric(1, 90).optional(),
    timezone: z.string().min(1).max(64).default("Asia/Dhaka"),
  })
  .superRefine((d, ctx) => {
    if (d.frequency !== "as_needed" && d.times.length === 0) {
      ctx.addIssue({ code: "custom", path: ["times"], message: "validation.atLeastOne" });
    }
    if (d.frequency === "specific_days" && !(d.days_of_week && d.days_of_week.length)) {
      ctx.addIssue({ code: "custom", path: ["days_of_week"], message: "validation.atLeastOne" });
    }
    if (d.frequency === "interval" && !d.interval_days) {
      ctx.addIssue({ code: "custom", path: ["interval_days"], message: "validation.required" });
    }
    if (new Set(d.times).size !== d.times.length) {
      ctx.addIssue({ code: "custom", path: ["times"], message: "validation.duplicateTime" });
    }
  });
export type ScheduleInput = z.infer<typeof scheduleSchema>;

/** Convert "1+0+1" (morning+noon+night) into times using user meal times. */
export function dosePatternToTimes(
  pattern: string,
  slots: string[] = ["08:00", "14:00", "21:00", "23:00"],
): string[] {
  const parts = pattern.split("+").map(Number);
  const usedSlots = parts.length === 3 ? [slots[0], slots[1], slots[2]] : slots.slice(0, parts.length);
  return parts.flatMap((n, i) => (n > 0 && usedSlots[i] ? [usedSlots[i]!] : []));
}

// ------------------------------------------------------------------ tracking
export const healthMetricSchema = z
  .object({
    family_member_id: z.string().uuid(),
    metric_type: z.enum(METRIC_TYPES),
    value: numeric(0, 1000),
    value2: numeric(0, 300).optional(),
    context: z.enum(["fasting", "after_meal", "random", "resting", "other"]).optional(),
    measured_at: z.string().datetime({ offset: true }),
    note: optionalText(500),
  })
  .superRefine((d, ctx) => {
    const limits: Record<string, [number, number]> = {
      weight: [0.5, 400],
      height: [30, 250],
      blood_pressure: [50, 300],
      blood_glucose: [1, 50],
      heart_rate: [20, 250],
      spo2: [50, 100],
      temperature: [90, 110],
    };
    const [lo, hi] = limits[d.metric_type]!;
    if (d.value < lo || d.value > hi) ctx.addIssue({ code: "custom", path: ["value"], message: "validation.range" });
    if (d.metric_type === "blood_pressure") {
      if (d.value2 === undefined) ctx.addIssue({ code: "custom", path: ["value2"], message: "validation.required" });
      else if (d.value2 >= d.value) ctx.addIssue({ code: "custom", path: ["value2"], message: "validation.bpOrder" });
    }
  });
export type HealthMetricInput = z.infer<typeof healthMetricSchema>;

export const healthGoalSchema = z.object({
  family_member_id: z.string().uuid(),
  metric_type: z.enum(METRIC_TYPES),
  target_value: numeric(0, 1000),
  target_date: isoDate.optional(),
  reminder_time: hhmm.optional(),
});

export const appointmentSchema = z.object({
  family_member_id: z.string().uuid(),
  doctor_name: z.string().trim().min(1, "validation.required").max(120),
  facility_name: optionalText(200),
  scheduled_at: z.string().datetime({ offset: true }),
  reason: optionalText(500),
  status: z.enum(APPOINTMENT_STATUSES).default("scheduled"),
  reminder_minutes_before: numeric(0, 10080).default(60),
});

export const expenseSchema = z.object({
  family_member_id: z.string().uuid(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: numeric(0.01, 100_000_000),
  expense_date: pastOrToday,
  description: optionalText(300),
  vendor: optionalText(200),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;

// ------------------------------------------------------------------ blood
export const bloodDonorSchema = z.object({
  blood_group: z.enum(BLOOD_GROUPS),
  district: z.string().trim().min(2, "validation.required").max(60),
  upazila: optionalText(60),
  phone: bdPhoneSchema,
  last_donation_date: pastOrToday.optional(),
  is_available: z.boolean().default(true),
  share_phone: z.boolean().default(false),
  consent: z.literal(true, { errorMap: () => ({ message: "validation.acceptTerms" }) }),
});
export type BloodDonorInput = z.infer<typeof bloodDonorSchema>;

export const bloodRequestSchema = z.object({
  blood_group: z.enum(BLOOD_GROUPS),
  units_needed: numeric(1, 20),
  hospital_name: z.string().trim().min(2, "validation.required").max(200),
  district: z.string().trim().min(2, "validation.required").max(60),
  needed_by: z.string().datetime({ offset: true }),
  contact_phone: bdPhoneSchema,
  patient_note: optionalText(300),
});
export type BloodRequestInput = z.infer<typeof bloodRequestSchema>;

// ------------------------------------------------------------------ emergency
export const emergencyContactSchema = z.object({
  name: z.string().trim().min(1, "validation.required").max(100),
  relationship: optionalText(50),
  phone: bdPhoneSchema,
});

export const emergencyProfileSchema = z.object({
  family_member_id: z.string().uuid(),
  is_enabled: z.boolean(),
  show_blood_group: z.boolean().default(true),
  show_allergies: z.boolean().default(true),
  show_conditions: z.boolean().default(true),
  show_medications: z.boolean().default(false),
  emergency_contacts: z.array(emergencyContactSchema).max(5).default([]),
  additional_notes: optionalText(500),
});

// ------------------------------------------------------------------ admin
export const hospitalSchema = z.object({
  name_en: z.string().trim().min(2).max(200),
  name_bn: optionalText(200),
  facility_type: z.enum(FACILITY_TYPES),
  division: z.string().trim().min(2).max(40),
  district: z.string().trim().min(2).max(60),
  upazila: optionalText(60),
  address: z.string().trim().min(3).max(400),
  latitude: numeric(20, 27),
  longitude: numeric(88, 93),
  phone: optionalText(40),
  emergency_phone: optionalText(40),
  website: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  is_24_7: z.boolean().default(false),
  services: z.array(z.string().trim().min(1).max(60)).max(40).default([]),
  source: optionalText(300),
});
export type HospitalInput = z.infer<typeof hospitalSchema>;

export const pharmacyInputSchema = z.object({
  name_en: z.string().trim().min(2).max(200),
  name_bn: optionalText(200),
  division: z.string().trim().min(2).max(40),
  district: z.string().trim().min(2).max(60),
  upazila: optionalText(60),
  address: z.string().trim().min(3).max(400),
  latitude: numeric(20, 27),
  longitude: numeric(88, 93),
  phone: optionalText(40),
  is_24_7: z.boolean().default(false),
  source: optionalText(300),
});
export type PharmacyInput = z.infer<typeof pharmacyInputSchema>;

export const medicineCatalogSchema = z.object({
  brand_name: z.string().trim().min(1).max(200),
  generic_name: z.string().trim().min(1).max(200),
  strength: optionalText(60),
  dosage_form: optionalText(60),
  manufacturer: optionalText(200),
  description_en: optionalText(4000),
  description_bn: optionalText(4000),
  source: z.string().trim().min(3, "validation.sourceRequired").max(300),
});
export type MedicineCatalogInput = z.infer<typeof medicineCatalogSchema>;

export const medicinePriceSchema = z.object({
  catalog_id: z.string().uuid(),
  unit_price: numeric(0, 1_000_000),
  pack_size: numeric(1, 10_000).optional(),
  effective_date: isoDate,
  source: z.string().trim().min(3, "validation.sourceRequired").max(300),
});

export const articleSchema = z
  .object({
    slug: z.string().trim().regex(/^[a-z0-9-]{3,120}$/, "validation.slug"),
    category: z.string().trim().min(2).max(60),
    title_en: optionalText(200),
    title_bn: optionalText(200),
    summary_en: optionalText(500),
    summary_bn: optionalText(500),
    body_en: optionalText(50_000),
    body_bn: optionalText(50_000),
    status: z.enum(ARTICLE_STATUSES),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
    sources: z.array(z.object({ title: z.string().min(1).max(300), url: z.string().url() })).max(20).default([]),
  })
  .refine((d) => d.title_en || d.title_bn, { path: ["title_bn"], message: "validation.required" });
export type ArticleInput = z.infer<typeof articleSchema>;

export const complaintSchema = z.object({
  subject: z.string().trim().min(3, "validation.required").max(200),
  body: z.string().trim().min(10, "validation.required").max(5000),
});

/** Map a Zod error into { field: i18nKey } for forms that don't use RHF. */
export function zodFieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
