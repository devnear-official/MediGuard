import { Schema, model, type Model } from "mongoose";
import * as E from "../lib/enums";

const oid = (ref: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref, ...extra });
/** Every member-scoped collection carries memberId so authorization is one indexed check. */
const member = oid("FamilyMember", { required: true });
const make = (name: string, def: Record<string, unknown>, indexes: Array<Record<string, 1 | -1>> = []) => {
  const s = new Schema({ memberId: member, createdBy: oid("User"), ...def }, { timestamps: true });
  for (const ix of indexes) s.index(ix);
  return model(name, s) as unknown as Model<Record<string, any>>;
};

export const MedicalRecord = (() => {
  const s = new Schema(
    {
      memberId: member,
      recordType: { type: String, enum: E.RECORD_TYPES, required: true },
      title: { type: String, required: true, trim: true, maxlength: 200 },
      description: { type: String, maxlength: 2000 },
      recordDate: { type: Date, required: true },
      providerName: { type: String, maxlength: 200 },
      // Bytes live in Cloudinary; only the reference + metadata are stored here.
      file: {
        _id: false,
        publicId: String,
        resourceType: { type: String, enum: ["image", "raw"] },
        url: String,
        format: String,
        mimeType: { type: String, enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"] },
        size: { type: Number, min: 1, max: 10 * 1024 * 1024 },
      },
      ocrText: String,
      tags: { type: [String], default: [] },
      inOfflineWallet: { type: Boolean, default: false },
      createdBy: oid("User"),
    },
    { timestamps: true },
  );
  s.index({ memberId: 1, recordDate: -1 });
  s.index(
    { title: "text", providerName: "text", description: "text", ocrText: "text", tags: "text" },
    { weights: { title: 10, providerName: 5, description: 2, ocrText: 1 } },
  );
  return model("MedicalRecord", s);
})();

export const RecordShare = model(
  "RecordShare",
  new Schema(
    {
      recordId: oid("MedicalRecord", { required: true, index: true }),
      tokenHash: { type: String, required: true, unique: true },
      expiresAt: { type: Date, required: true, index: { expires: "30d" } },
      revokedAt: Date,
      accessCount: { type: Number, default: 0 },
      maxAccess: { type: Number, default: 20, min: 1, max: 1000 },
      createdBy: oid("User", { required: true }),
    },
    { timestamps: true },
  ),
);

// Prescription items are always read with their prescription → embedded.
export const Prescription = make(
  "Prescription",
  {
    medicalRecordId: oid("MedicalRecord"),
    doctorName: { type: String, maxlength: 120 },
    doctorSpecialty: { type: String, maxlength: 120 },
    chamber: { type: String, maxlength: 200 },
    patientName: { type: String, maxlength: 120 },
    patientAge: { type: String, maxlength: 20 },
    patientSex: { type: String, maxlength: 20 },
    issuedDate: Date,
    diagnosis: { type: String, maxlength: 1000 },
    advice: String,
    followUp: String,
    tests: { type: [{ type: String, maxlength: 200 }], default: [] },
    extractionStatus: { type: String, enum: E.EXTRACTION_STATUSES, default: "pending" },
    extractionRaw: Schema.Types.Mixed, // raw AI output, kept for audit; never treated as verified
    extractionConfidence: { type: Number, min: 0, max: 1 },
    confirmedAt: Date,
    confirmedBy: oid("User"),
    items: [
      {
        medicineName: { type: String, required: true, maxlength: 200 },
        catalogId: oid("MedicineCatalog"),
        strength: String,
        dosageForm: String,
        dose: String,
        route: String,
        refill: String,
        dosePattern: { type: String, match: /^[0-9]+(\.[0-9]+)?(\+[0-9]+(\.[0-9]+)?){2,3}$/ },
        frequencyText: String,
        timing: { type: String, enum: ["before_meal", "after_meal", "with_meal", "any"] },
        durationDays: { type: Number, min: 1, max: 3650 },
        instructions: String,
        aiConfidence: { type: Number, min: 0, max: 1 },
        userVerified: { type: Boolean, default: false },
      },
    ],
  },
  [{ memberId: 1, issuedDate: -1 }],
);

export const Allergy = make(
  "Allergy",
  {
    allergen: { type: String, required: true, maxlength: 120 },
    allergenType: { type: String, enum: E.ALLERGEN_TYPES, required: true },
    reaction: String,
    severity: { type: String, enum: E.ALLERGY_SEVERITIES, required: true },
    notedDate: Date,
  },
  [{ memberId: 1 }],
);

export const MedicalCondition = make(
  "MedicalCondition",
  {
    name: { type: String, required: true, maxlength: 200 },
    kind: { type: String, enum: E.CONDITION_KINDS, required: true },
    diagnosedDate: Date,
    resolvedDate: Date,
    isActive: { type: Boolean, default: true },
    notes: String,
  },
  [{ memberId: 1 }],
);

export const DoctorVisit = make(
  "DoctorVisit",
  {
    doctorName: { type: String, required: true, maxlength: 120 },
    specialty: String,
    facilityName: String,
    visitDate: { type: Date, required: true },
    reason: String,
    notes: String,
    followUpDate: Date,
    fee: { type: Number, min: 0 },
    prescriptionId: oid("Prescription"),
  },
  [{ memberId: 1, visitDate: -1 }],
);

export const LabReport = make(
  "LabReport",
  {
    medicalRecordId: oid("MedicalRecord"),
    labName: String,
    reportDate: Date,
    extractionStatus: { type: String, enum: E.EXTRACTION_STATUSES, default: "pending" },
    extractionRaw: Schema.Types.Mixed,
    extractionConfidence: { type: Number, min: 0, max: 1 },
    explanation: Schema.Types.Mixed, // AI-generated, educational only; stored apart from findings
    explanationModel: String,
    explainedAt: Date,
    confirmedAt: Date,
    // Original values are preserved exactly as extracted/entered; flag derives from the supplied range.
    results: [
      {
        testName: { type: String, required: true, maxlength: 200 },
        testKey: String,
        valueNumeric: Number,
        valueText: String,
        unit: String,
        refLow: Number,
        refHigh: Number,
        refText: String,
        flag: { type: String, enum: E.LAB_FLAGS, default: "unknown" },
        aiConfidence: { type: Number, min: 0, max: 1 },
        userCorrected: { type: Boolean, default: false },
      },
    ],
  },
  [{ memberId: 1, reportDate: -1 }, { "results.testKey": 1 }],
);

export const Medication = make(
  "Medication",
  {
    prescriptionId: oid("Prescription"),
    catalogId: oid("MedicineCatalog"),
    name: { type: String, required: true, maxlength: 200 },
    genericName: String,
    strength: String,
    dosageForm: String,
    doseAmount: { type: Number, default: 1, min: 0.01 },
    doseUnit: { type: String, default: "tablet" },
    instructions: String,
    startDate: { type: Date, default: Date.now },
    endDate: Date,
    status: { type: String, enum: E.MEDICATION_STATUSES, default: "active" },
    stockQuantity: { type: Number, min: 0 },
    refillThresholdDays: { type: Number, default: 5, min: 0, max: 90 },
    expiryDate: Date,
    schedules: [
      {
        frequency: { type: String, enum: E.FREQUENCIES, required: true },
        times: { type: [{ type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ }], default: [] },
        daysOfWeek: [{ type: Number, min: 0, max: 6 }],
        intervalDays: { type: Number, min: 1, max: 90 },
        timezone: { type: String, default: "Asia/Dhaka" },
        startDate: { type: Date, default: Date.now },
        endDate: Date,
        active: { type: Boolean, default: true },
      },
    ],
  },
  [{ memberId: 1, status: 1 }],
);

const logSchema = new Schema(
  {
    medicationId: oid("Medication", { required: true }),
    scheduleId: Schema.Types.ObjectId,
    memberId: member, // always derived server-side from the medication
    scheduledFor: { type: Date, required: true },
    status: { type: String, enum: E.DOSE_STATUSES, required: true },
    takenAt: Date,
    doseAmount: Number,
    loggedBy: oid("User"),
    note: { type: String, maxlength: 500 },
  },
  { timestamps: true },
);
// Idempotent logging (also makes offline sync safe to retry).
logSchema.index({ medicationId: 1, scheduledFor: 1 }, { unique: true });
logSchema.index({ memberId: 1, scheduledFor: -1 });
export const MedicationLog = model("MedicationLog", logSchema);

export const HealthMetric = make(
  "HealthMetric",
  {
    metricType: { type: String, enum: E.METRIC_TYPES, required: true },
    value: { type: Number, required: true },
    value2: Number, // diastolic for blood pressure
    unit: { type: String, required: true },
    context: { type: String, enum: ["fasting", "after_meal", "random", "resting", "other"] },
    measuredAt: { type: Date, required: true },
    note: { type: String, maxlength: 500 },
  },
  [{ memberId: 1, metricType: 1, measuredAt: -1 }],
);

export const HealthGoal = make(
  "HealthGoal",
  {
    metricType: { type: String, enum: E.METRIC_TYPES, required: true },
    targetValue: { type: Number, required: true },
    targetDate: Date,
    reminderTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
    active: { type: Boolean, default: true },
  },
  [{ memberId: 1 }],
);

export const Appointment = make(
  "Appointment",
  {
    doctorName: { type: String, required: true, maxlength: 120 },
    specialty: String,
    facilityName: String,
    scheduledAt: { type: Date, required: true },
    reason: String,
    questions: [String], // questions to ask at the visit
    notes: String,
    status: { type: String, enum: E.APPOINTMENT_STATUSES, default: "scheduled" },
    reminderMinutesBefore: { type: Number, default: 60, min: 0, max: 10080 },
  },
  [{ memberId: 1, scheduledAt: -1 }, { status: 1, scheduledAt: 1 }],
);

export const HealthExpense = make(
  "HealthExpense",
  {
    category: { type: String, enum: E.EXPENSE_CATEGORIES, required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", maxlength: 3 },
    spentOn: { type: Date, required: true },
    description: { type: String, maxlength: 300 },
    medicalRecordId: oid("MedicalRecord"),
  },
  [{ memberId: 1, spentOn: -1 }],
);

export const EmergencyProfile = model(
  "EmergencyProfile",
  new Schema(
    {
      memberId: oid("FamilyMember", { required: true, unique: true }),
      enabled: { type: Boolean, default: false }, // nothing is public until the owner turns it on
      tokenHash: { type: String, index: { unique: true, sparse: true } },
      show: {
        _id: false,
        bloodGroup: { type: Boolean, default: true },
        allergies: { type: Boolean, default: true },
        conditions: { type: Boolean, default: true },
        medications: { type: Boolean, default: false },
        contacts: { type: Boolean, default: true },
      },
      contacts: [
        { name: { type: String, required: true, maxlength: 100 }, relationship: String, phone: { type: String, required: true } },
      ],
      note: { type: String, maxlength: 500 },
    },
    { timestamps: true },
  ),
);

export const EmergencyAccessLog = model(
  "EmergencyAccessLog",
  new Schema(
    { memberId: oid("FamilyMember", { index: true }), ipHash: String, userAgent: { type: String, maxlength: 200 } },
    { timestamps: { createdAt: true, updatedAt: false } },
  ),
);

export const Notification = model(
  "Notification",
  new Schema(
    {
      userId: oid("User", { required: true }),
      memberId: oid("FamilyMember"),
      type: { type: String, enum: E.NOTIFICATION_TYPES, required: true },
      title: { type: String, required: true, maxlength: 200 },
      body: { type: String, maxlength: 1000 },
      data: Schema.Types.Mixed,
      readAt: Date,
    },
    { timestamps: true },
  ).index({ userId: 1, readAt: 1, createdAt: -1 }),
);

export const AuditLog = model(
  "AuditLog",
  new Schema(
    {
      actorId: oid("User", { index: true }),
      action: { type: String, required: true },
      entity: String,
      entityId: String,
      memberId: oid("FamilyMember"),
      meta: Schema.Types.Mixed, // never contains medical content or secrets
      ipHash: String,
    },
    { timestamps: { createdAt: true, updatedAt: false } },
  ).index({ createdAt: -1 }),
);
