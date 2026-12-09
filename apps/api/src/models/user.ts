import { Schema, model, type InferSchemaType } from "mongoose";
import { APP_ROLES, LANGUAGES } from "../lib/enums";

/** Account, profile and admin roles in one document. */
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    fullName: { type: String, default: "", maxlength: 100 },
    phone: { type: String, match: /^\+[1-9][0-9]{7,14}$/ },
    preferredLanguage: { type: String, enum: LANGUAGES, default: "bn" },
    timezone: { type: String, default: "Asia/Dhaka", maxlength: 64 },
    avatarKey: String,
    onboardingCompleted: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "suspended"], default: "active" },
    // Roles are only writable by admin code paths, never by profile updates.
    roles: { type: [{ type: String, enum: APP_ROLES }], default: [] },
    tokenVersion: { type: Number, default: 0 }, // bump to invalidate every session
    mustChangePassword: { type: Boolean, default: false }, // set for admin accounts created with a temporary password
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    consents: [
      {
        _id: false,
        type: {
          type: String,
          enum: ["terms", "privacy", "ai_processing", "blood_donor_listing", "caregiver_sharing", "analytics"],
          required: true,
        },
        version: { type: String, required: true },
        grantedAt: { type: Date, default: Date.now },
        revokedAt: Date,
      },
    ],
  },
  { timestamps: true },
);
export type UserDoc = InferSchemaType<typeof userSchema>;
export const User = model("User", userSchema);

/** Refresh tokens (rotating) and password-reset tokens. Only hashes stored; TTL-expired automatically. */
const authTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["refresh", "password_reset"], required: true },
    tokenHash: { type: String, required: true, unique: true },
    family: String, // refresh-token family, to revoke on reuse detection
    usedAt: Date,
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    userAgent: { type: String, maxlength: 200 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const AuthToken = model("AuthToken", authTokenSchema);
