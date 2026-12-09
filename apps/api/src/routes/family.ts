import { Router } from "express";
import { z } from "zod";
import type { AuthService } from "../services/auth";
import { handler, requireAuth, validateBody, type AuthedRequest } from "../middleware";
import { FamilyMember, CaregiverPermission } from "../models/family";
import * as H from "../models/health";
import { User } from "../models/user";
import { ACCESS_LEVELS, BLOOD_GROUPS, RELATIONSHIPS, SEXES } from "../lib/enums";
import { LEVEL, accessibleMemberIds, audit, isObjectId, memberAccessLevel, requireMemberAccess } from "../services/access";
import { badRequest, conflict, notFound } from "../lib/errors";
import { hashToken, randomToken } from "../lib/crypto";
import type { Storage } from "../services/storage";
import { ScanJob } from "../models/platform";

const date = z.coerce.date();
const memberBody = z.object({
  fullName: z.string().trim().min(1).max(100),
  relationship: z.enum(RELATIONSHIPS).refine((r) => r !== "self", "The self profile is created automatically"),
  dateOfBirth: date.refine((d) => d <= new Date(), "Date of birth cannot be in the future").optional(),
  sex: z.enum(SEXES).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  heightCm: z.number().min(30).max(250).optional(),
  notes: z.string().max(1000).optional(),
});
const memberPatch = memberBody.partial().extend({ bloodGroup: z.enum(BLOOD_GROUPS).nullable().optional() }).strict();
const inviteBody = z.object({
  email: z.string().trim().toLowerCase().email(),
  accessLevel: z.enum(ACCESS_LEVELS).default("viewer"),
  expiresAt: date.refine((d) => d > new Date(), "Expiry must be in the future").optional(),
});
const acceptBody = z.object({ code: z.string().trim().min(4).max(32) });

const MAX_CAREGIVERS = 10;
const memberOut = (m: any, level: number) => ({
  id: String(m._id),
  fullName: m.fullName,
  relationship: m.relationship,
  dateOfBirth: m.dateOfBirth ?? null,
  sex: m.sex,
  bloodGroup: m.bloodGroup ?? null,
  heightCm: m.heightCm ?? null,
  notes: m.notes ?? null,
  isOwner: level >= LEVEL.owner,
  accessLevel: level >= LEVEL.owner ? "owner" : (["", "viewer", "editor", "manager"][level] ?? "viewer"),
  createdAt: m.createdAt,
});

/** Removes everything owned by a family member (replaces Postgres ON DELETE CASCADE). */
export async function purgeMemberData(memberId: string, storage: Storage) {
  const recs = await H.MedicalRecord.find({ memberId }).select("_id file").lean();
  for (const rec of recs) if (rec.file?.publicId) await storage.remove({ publicId: rec.file.publicId, resourceType: rec.file.resourceType as "image" | "raw" }).catch(() => undefined);
  const scans = await ScanJob.find({ memberId }).select("file").lean();
  for (const s of scans) if (s.file?.publicId) await storage.remove({ publicId: s.file.publicId, resourceType: s.file.resourceType as "image" | "raw" }).catch(() => undefined);
  await ScanJob.deleteMany({ memberId });
  await H.RecordShare.deleteMany({ recordId: { $in: recs.map((r) => r._id) } });
  await Promise.all(
    [H.MedicalRecord, H.Prescription, H.Allergy, H.MedicalCondition, H.DoctorVisit, H.LabReport, H.Medication,
     H.MedicationLog, H.HealthMetric, H.HealthGoal, H.Appointment, H.HealthExpense, H.EmergencyProfile, H.EmergencyAccessLog,
    ].map((m: any) => m.deleteMany({ memberId })),
  );
  await H.Notification.deleteMany({ memberId });
  await CaregiverPermission.deleteMany({ familyMemberId: memberId });
  await FamilyMember.deleteOne({ _id: memberId });
}

export function familyRoutes(auth: AuthService, storage: Storage) {
  const r = Router();
  r.use(requireAuth(auth));
  const uid = (req: any) => (req as AuthedRequest).userId;

  r.get("/", handler(async (req, res) => {
    const ids = await accessibleMemberIds(uid(req));
    const members = await FamilyMember.find({ _id: { $in: ids } }).sort({ createdAt: 1 }).lean();
    const out = await Promise.all(members.map(async (m) => memberOut(m, await memberAccessLevel(uid(req), String(m._id)))));
    // self first
    out.sort((a, b) => Number(b.relationship === "self") - Number(a.relationship === "self"));
    res.json({ members: out });
  }));

  r.post("/", validateBody(memberBody), handler(async (req, res) => {
    const count = await FamilyMember.countDocuments({ ownerId: uid(req) });
    if (count >= 30) throw badRequest("Family member limit reached");
    const m = await FamilyMember.create({ ...req.body, ownerId: uid(req) });
    await H.EmergencyProfile.create({ memberId: m._id });
    await audit(uid(req), "member.create", "family_member", String(m._id), String(m._id));
    res.status(201).json({ member: memberOut(m, LEVEL.owner) });
  }));

  r.get("/:id", handler(async (req, res) => {
    const id = String(req.params.id);
    const level = await requireMemberAccess(uid(req), id, LEVEL.viewer);
    const m = await FamilyMember.findById(id).lean();
    if (!m) throw notFound();
    res.json({ member: memberOut(m, level) });
  }));

  r.patch("/:id", validateBody(memberPatch), handler(async (req, res) => {
    const id = String(req.params.id);
    await requireMemberAccess(uid(req), id, LEVEL.editor);
    const { bloodGroup, ...rest } = req.body;
    const update: any = { $set: rest };
    if (bloodGroup === null) update.$unset = { bloodGroup: 1 };
    else if (bloodGroup) update.$set.bloodGroup = bloodGroup;
    const m = await FamilyMember.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean();
    if (!m) throw notFound();
    res.json({ member: memberOut(m, await memberAccessLevel(uid(req), id)) });
  }));

  r.delete("/:id", handler(async (req, res) => {
    const id = String(req.params.id);
    await requireMemberAccess(uid(req), id, LEVEL.owner);
    const m = await FamilyMember.findById(id).select("relationship").lean();
    if (!m) throw notFound();
    if (m.relationship === "self") throw badRequest("Your own profile cannot be removed; delete your account instead");
    await purgeMemberData(id, storage);
    await audit(uid(req), "member.delete", "family_member", id);
    res.status(204).end();
  }));

  // ---------------- caregivers (owner only)
  r.get("/:id/caregivers", handler(async (req, res) => {
    const id = String(req.params.id);
    await requireMemberAccess(uid(req), id, LEVEL.owner);
    const rows = await CaregiverPermission.find({ familyMemberId: id, status: { $in: ["pending", "accepted"] } }).sort({ createdAt: -1 }).lean();
    res.json({
      caregivers: rows.map((c) => ({
        id: String(c._id), email: c.inviteEmail, accessLevel: c.accessLevel, status: c.status,
        expiresAt: c.expiresAt ?? null, acceptedAt: c.acceptedAt ?? null,
      })),
    });
  }));

  r.post("/:id/caregivers", validateBody(inviteBody), handler(async (req, res) => {
    const id = String(req.params.id);
    await requireMemberAccess(uid(req), id, LEVEL.owner);
    const me = await User.findById(uid(req)).select("email").lean();
    if (me?.email === req.body.email) throw badRequest("You cannot invite yourself");
    const active = await CaregiverPermission.countDocuments({ familyMemberId: id, status: { $in: ["pending", "accepted"] } });
    if (active >= MAX_CAREGIVERS) throw badRequest("Too many caregivers for this profile");
    const code = randomToken(5).toUpperCase();
    const row = await CaregiverPermission.create({
      familyMemberId: id, inviteEmail: req.body.email, inviteCodeHash: hashToken(code),
      accessLevel: req.body.accessLevel, grantedBy: uid(req), expiresAt: req.body.expiresAt,
    });
    await audit(uid(req), "caregiver.invite", "family_member", id, id);
    // The code is returned ONCE to the owner, to share out-of-band; only its hash is stored.
    res.status(201).json({ id: String(row._id), code });
  }));

  r.delete("/:id/caregivers/:permissionId", handler(async (req, res) => {
    const id = String(req.params.id);
    const pid = String(req.params.permissionId);
    if (!isObjectId(pid)) throw notFound();
    const perm = await CaregiverPermission.findOne({ _id: pid, familyMemberId: id });
    if (!perm) throw notFound();
    // The owner or the caregiver themself may revoke.
    const isOwner = (await memberAccessLevel(uid(req), id)) >= LEVEL.owner;
    const isSelf = perm.caregiverUserId && String(perm.caregiverUserId) === uid(req);
    if (!isOwner && !isSelf) throw notFound();
    perm.status = "revoked";
    perm.revokedAt = new Date();
    perm.set("inviteCodeHash", undefined);
    await perm.save();
    await audit(uid(req), "caregiver.revoke", "family_member", id, id);
    res.status(204).end();
  }));
  return r;
}

/** Mounted at /caregiver-invites: accept an invite with a code (port of accept_caregiver_invite). */
export function inviteRoutes(auth: AuthService) {
  const r = Router();
  r.use(requireAuth(auth));
  r.post("/accept", validateBody(acceptBody), handler(async (req, res) => {
    const me = await User.findById((req as AuthedRequest).userId).select("email").lean();
    const row = await CaregiverPermission.findOne({
      inviteCodeHash: hashToken(req.body.code.toUpperCase()), status: "pending",
    });
    // One generic failure for wrong code, wrong account, or expired invite.
    if (!row || row.inviteEmail !== me?.email || (row.expiresAt && row.expiresAt <= new Date())) throw conflict("Invalid or expired invite");
    row.caregiverUserId = (req as AuthedRequest).userId as any;
    row.status = "accepted";
    row.acceptedAt = new Date();
    row.set("inviteCodeHash", undefined);
    await row.save();
    await H.Notification.create({
      userId: row.grantedBy, memberId: row.familyMemberId, type: "caregiver_alert",
      title: "Caregiver joined", body: "A caregiver accepted your invitation.",
    });
    await audit((req as AuthedRequest).userId, "caregiver.accept", "family_member", String(row.familyMemberId), String(row.familyMemberId));
    res.json({ memberId: String(row.familyMemberId) });
  }));
  return r;
}
