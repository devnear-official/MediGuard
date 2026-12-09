import { Schema, model } from "mongoose";
import { ACCESS_LEVELS, BLOOD_GROUPS, INVITE_STATUSES, RELATIONSHIPS, SEXES } from "../lib/enums";

const oid = (ref: string, extra: object = {}) => ({ type: Schema.Types.ObjectId, ref, ...extra });

const familyMemberSchema = new Schema(
  {
    ownerId: oid("User", { required: true, index: true }),
    linkedUserId: oid("User", { index: { sparse: true } }), // member who has their own account
    fullName: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    relationship: { type: String, enum: RELATIONSHIPS, required: true },
    dateOfBirth: {
      type: Date,
      validate: { validator: (d: Date) => d <= new Date(), message: "dateOfBirth cannot be in the future" },
    },
    sex: { type: String, enum: SEXES, default: "unspecified" },
    bloodGroup: { type: String, enum: BLOOD_GROUPS },
    heightCm: { type: Number, min: 30, max: 250 },
    avatarKey: String,
    notes: { type: String, maxlength: 1000 },
  },
  { timestamps: true },
);
// One "self" profile per account (partial unique index).
familyMemberSchema.index(
  { ownerId: 1 },
  { unique: true, partialFilterExpression: { relationship: "self" }, name: "one_self_per_owner" },
);
export const FamilyMember = model("FamilyMember", familyMemberSchema);

const caregiverSchema = new Schema(
  {
    familyMemberId: oid("FamilyMember", { required: true, index: true }),
    caregiverUserId: oid("User"),
    inviteEmail: { type: String, required: true, lowercase: true, trim: true },
    inviteCodeHash: { type: String },
    accessLevel: { type: String, enum: ACCESS_LEVELS, default: "viewer" },
    status: { type: String, enum: INVITE_STATUSES, default: "pending" },
    grantedBy: oid("User", { required: true }),
    expiresAt: Date,
    acceptedAt: Date,
    revokedAt: Date,
  },
  { timestamps: true },
);
caregiverSchema.index({ caregiverUserId: 1, status: 1 });
caregiverSchema.index(
  { inviteCodeHash: 1 },
  { unique: true, partialFilterExpression: { inviteCodeHash: { $type: "string" } } },
);
export const CaregiverPermission = model("CaregiverPermission", caregiverSchema);
