import { Schema, model } from "mongoose";
import { EXTRACTION_STATUSES } from "../lib/enums";

const oid = (ref: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref, ...extra });

export const ORG_TYPES = ["hospital", "clinic", "pharmacy", "blood_bank", "diagnostic_center", "ambulance", "other"] as const;
export const ORG_PERMISSIONS = ["view", "edit"] as const;

/** Hospitals, pharmacies, blood banks, clinics, diagnostic centres… (the public directory). */
const orgSchema = new Schema(
  {
    type: { type: String, enum: ORG_TYPES, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    address: { type: String, trim: true, maxlength: 400 },
    division: { type: String, trim: true, maxlength: 60 },
    district: { type: String, trim: true, maxlength: 60, index: true },
    phone: { type: String, maxlength: 30 },
    email: { type: String, lowercase: true, maxlength: 254 },
    website: { type: String, maxlength: 300 },
    location: { type: { type: String, enum: ["Point"] }, coordinates: { type: [Number] } },
    openingHours: { type: String, maxlength: 300 },
    hoursVerified: { type: Boolean, default: false }, // hours are only shown publicly when verified
    services: { type: [{ type: String, maxlength: 60 }], default: [] },
    emergency24h: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active", index: true },
    createdBy: oid("User"),
  },
  { timestamps: true },
);
orgSchema.index({ location: "2dsphere" }, { sparse: true });
orgSchema.index({ name: "text", address: "text", district: "text" });
export const Organization = model("Organization", orgSchema);

/** Which admin may manage which organisation, and how. The ONLY source of org-level authority. */
const assignmentSchema = new Schema(
  {
    userId: oid("User", { required: true, index: true }),
    orgId: oid("Organization", { required: true, index: true }),
    permissions: { type: [{ type: String, enum: ORG_PERMISSIONS }], default: ["view"] },
    assignedBy: oid("User"),
  },
  { timestamps: true },
);
assignmentSchema.index({ userId: 1, orgId: 1 }, { unique: true });
export const OrgAssignment = model("OrgAssignment", assignmentSchema);

/** Super-admin-controlled switches (registration_open, scan_enabled, maintenance_mode). */
export const SystemSetting = model("SystemSetting", new Schema({ key: { type: String, unique: true, required: true }, value: Schema.Types.Mixed, updatedBy: oid("User") }, { timestamps: true }));

/** One-time flags (e.g. "superadmin_seeded") — a unique key makes seeding atomic and non-repeatable. */
export const Meta = model("Meta", new Schema({ key: { type: String, unique: true, required: true }, at: { type: Date, default: Date.now } }));

/** Prescription analysis job. The original file is never modified; results are kept separate from reviewed data. */
const scanSchema = new Schema(
  {
    memberId: oid("FamilyMember", { required: true, index: true }),
    createdBy: oid("User", { required: true }),
    file: {
      _id: false,
      publicId: String, resourceType: { type: String, enum: ["image", "raw"] }, url: String, format: String,
      mimeType: { type: String, enum: ["image/jpeg", "image/png", "image/webp", "application/pdf"] }, size: Number,
    },
    status: { type: String, enum: [...EXTRACTION_STATUSES, "rejected", "queued"], default: "queued", index: true },
    attempts: { type: Number, default: 0 },
    nextAttemptAt: { type: Date, default: Date.now },
    lockedAt: Date,
    errorLog: [{ _id: false, at: Date, message: { type: String, maxlength: 500 } }],
    engineVersion: String,
    aiConsent: { type: Boolean, default: false }, // the uploader's active consent to third-party AI at upload time
    ocrMode: { type: String, enum: ["native", "smart", "full"] }, // mode actually requested from the engine
    result: Schema.Types.Mixed, // raw engine output (immutable after processing)
    reviewed: Schema.Types.Mixed, // user's corrected data (draft until confirmed)
    confirmedAt: Date,
    confirmedBy: oid("User"),
    prescriptionId: oid("Prescription"),
    medicalRecordId: oid("MedicalRecord"),
  },
  { timestamps: true },
);
scanSchema.index({ status: 1, nextAttemptAt: 1 });
export const ScanJob = model("ScanJob", scanSchema);
