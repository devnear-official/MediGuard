/**
 * Domain enums. These mirror the PostgreSQL enum types defined in
 * supabase/migrations/0001_extensions_and_types.sql — keep them in sync.
 */

export const APP_ROLES = [
  "super_admin",
  "admin",
  "content_manager",
  "medical_reviewer",
  "support_staff",
] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const RELATIONSHIP_TYPES = [
  "self",
  "spouse",
  "father",
  "mother",
  "son",
  "daughter",
  "brother",
  "sister",
  "grandfather",
  "grandmother",
  "grandson",
  "granddaughter",
  "other",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const SEXES = ["male", "female", "other", "unspecified"] as const;
export type Sex = (typeof SEXES)[number];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

export const CAREGIVER_ACCESS_LEVELS = ["viewer", "editor", "manager"] as const;
export type CaregiverAccessLevel = (typeof CAREGIVER_ACCESS_LEVELS)[number];

export const RECORD_TYPES = [
  "prescription",
  "lab_report",
  "imaging",
  "discharge_summary",
  "vaccination",
  "invoice",
  "other",
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const MEDICATION_STATUSES = ["active", "paused", "completed", "discontinued"] as const;
export type MedicationStatus = (typeof MEDICATION_STATUSES)[number];

export const DOSE_STATUSES = ["taken", "skipped", "missed"] as const;
export type DoseStatus = (typeof DOSE_STATUSES)[number];

export const SCHEDULE_FREQUENCIES = ["daily", "specific_days", "interval", "as_needed"] as const;
export type ScheduleFrequency = (typeof SCHEDULE_FREQUENCIES)[number];

export const METRIC_TYPES = [
  "weight",
  "height",
  "blood_pressure",
  "blood_glucose",
  "heart_rate",
  "spo2",
  "temperature",
] as const;
export type MetricType = (typeof METRIC_TYPES)[number];

export const METRIC_UNITS: Record<MetricType, string> = {
  weight: "kg",
  height: "cm",
  blood_pressure: "mmHg",
  blood_glucose: "mmol/L",
  heart_rate: "bpm",
  spo2: "%",
  temperature: "°F",
};

export const ALLERGY_SEVERITIES = ["mild", "moderate", "severe", "life_threatening"] as const;
export type AllergySeverity = (typeof ALLERGY_SEVERITIES)[number];

export const ALLERGEN_TYPES = ["drug", "food", "environmental", "other"] as const;
export type AllergenType = (typeof ALLERGEN_TYPES)[number];

export const CONDITION_KINDS = ["chronic", "past_illness", "surgery", "injury", "other"] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

export const FACILITY_TYPES = [
  "government_hospital",
  "private_hospital",
  "clinic",
  "diagnostic_center",
  "emergency",
] as const;
export type FacilityType = (typeof FACILITY_TYPES)[number];

export const ARTICLE_STATUSES = ["draft", "in_review", "approved", "published", "archived"] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export const BLOOD_REQUEST_STATUSES = ["open", "fulfilled", "cancelled", "expired"] as const;
export type BloodRequestStatus = (typeof BLOOD_REQUEST_STATUSES)[number];

export const MODERATION_STATUSES = ["pending", "approved", "rejected", "suspended"] as const;
export type ModerationStatus = (typeof MODERATION_STATUSES)[number];

export const EXPENSE_CATEGORIES = ["medicine", "doctor_fee", "hospital", "diagnostic", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXTRACTION_STATUSES = ["pending", "processing", "needs_review", "confirmed", "failed"] as const;
export type ExtractionStatus = (typeof EXTRACTION_STATUSES)[number];

export const NOTIFICATION_TYPES = [
  "medication_reminder",
  "appointment_reminder",
  "refill_reminder",
  "follow_up",
  "caregiver_alert",
  "record_reminder",
  "blood_request",
  "system",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const LAB_FLAGS = ["low", "normal", "high", "critical_low", "critical_high", "unknown"] as const;
export type LabFlag = (typeof LAB_FLAGS)[number];

export const APPOINTMENT_STATUSES = ["scheduled", "completed", "cancelled", "missed"] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const COMPLAINT_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const LANGUAGES = ["bn", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** Bangladesh's eight administrative divisions. */
export const BD_DIVISIONS = [
  "Barishal",
  "Chattogram",
  "Dhaka",
  "Khulna",
  "Mymensingh",
  "Rajshahi",
  "Rangpur",
  "Sylhet",
] as const;
export type BdDivision = (typeof BD_DIVISIONS)[number];

/** Which admin roles may perform which admin capabilities (enforced again in SQL). */
export const ADMIN_CAPABILITIES = {
  manageRoles: ["super_admin"],
  manageUsers: ["super_admin", "admin"],
  viewUsers: ["super_admin", "admin", "support_staff"],
  manageContent: ["super_admin", "admin", "content_manager"],
  reviewContent: ["super_admin", "medical_reviewer"],
  manageDirectory: ["super_admin", "admin", "content_manager"],
  manageMedicineCatalog: ["super_admin", "admin", "medical_reviewer"],
  moderateDonors: ["super_admin", "admin", "support_staff"],
  handleComplaints: ["super_admin", "admin", "support_staff"],
  viewAiUsage: ["super_admin", "admin"],
  viewAnalytics: ["super_admin", "admin"],
  viewAuditLogs: ["super_admin", "admin"],
} as const satisfies Record<string, readonly AppRole[]>;
export type AdminCapability = keyof typeof ADMIN_CAPABILITIES;

export function roleCan(roles: readonly AppRole[], capability: AdminCapability): boolean {
  const allowed = ADMIN_CAPABILITIES[capability] as readonly AppRole[];
  return roles.some((r) => allowed.includes(r));
}
