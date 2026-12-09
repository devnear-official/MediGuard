import { Router, type Request } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import bcrypt from "bcryptjs";
import type { AuthService } from "../services/auth";
import { handler, requireAuth, validateBody, type AuthedRequest } from "../middleware";
import { LEVEL, accessibleMemberIds, audit, isObjectId, requireMemberAccess } from "../services/access";
import * as H from "../models/health";
import { FamilyMember, CaregiverPermission } from "../models/family";
import { User, AuthToken } from "../models/user";
import { hashToken, randomToken } from "../lib/crypto";
import { badRequest, notFound, HttpError } from "../lib/errors";
import { out } from "./member-resources";
import { purgeMemberData } from "./family";
import type { Config } from "../config";
import type { Storage } from "../services/storage";
import { Types } from "mongoose";

const uid = (req: Request) => (req as AuthedRequest).userId;
const mid = (req: Request) => String(req.params.memberId);

// ------------------------------------------------------------------ emergency ID (member-scoped, authenticated)
const emergencyBody = z.object({
  show: z.object({ bloodGroup: z.boolean(), allergies: z.boolean(), conditions: z.boolean(), medications: z.boolean(), contacts: z.boolean() }).partial().optional(),
  contacts: z.array(z.object({ name: z.string().trim().min(1).max(100), relationship: z.string().trim().max(50).optional(), phone: z.string().regex(/^\+?[0-9 ()-]{6,20}$/) })).max(5).optional(),
  note: z.string().trim().max(500).optional(),
}).strict();

export function emergencyRoutes(config: Config) {
  const r = Router({ mergeParams: true });
  const view = (p: any) => ({ enabled: p.enabled, hasLink: !!p.tokenHash, show: p.show, contacts: p.contacts ?? [], note: p.note ?? null });

  r.get("/emergency", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const p = await H.EmergencyProfile.findOneAndUpdate({ memberId: mid(req) }, { $setOnInsert: { memberId: mid(req) } }, { upsert: true, new: true }).lean();
    res.json({ emergency: view(p) });
  }));

  r.put("/emergency", validateBody(emergencyBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.manager);
    const set: Record<string, unknown> = {};
    if (req.body.contacts) set.contacts = req.body.contacts;
    if (req.body.note !== undefined) set.note = req.body.note;
    for (const [k, v] of Object.entries(req.body.show ?? {})) set[`show.${k}`] = v;
    const p = await H.EmergencyProfile.findOneAndUpdate({ memberId: mid(req) }, { $set: set }, { upsert: true, new: true, runValidators: true }).lean();
    await audit(uid(req), "emergency.update", "emergency", mid(req), mid(req));
    res.json({ emergency: view(p) });
  }));

  /** Creates/rotates the public link. The token is shown ONCE; only its hash is stored. Owner only. */
  r.post("/emergency/link", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.owner);
    const token = randomToken(24);
    await H.EmergencyProfile.findOneAndUpdate({ memberId: mid(req) }, { $set: { tokenHash: hashToken(token), enabled: true } }, { upsert: true });
    await audit(uid(req), "emergency.link.rotate", "emergency", mid(req), mid(req));
    res.status(201).json({ token, url: `${config.WEB_URL}/e/${token}` });
  }));

  r.delete("/emergency/link", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.owner);
    await H.EmergencyProfile.updateOne({ memberId: mid(req) }, { $set: { enabled: false }, $unset: { tokenHash: 1 } });
    await audit(uid(req), "emergency.link.disable", "emergency", mid(req), mid(req));
    res.status(204).end();
  }));
  return r;
}

/** Public, unauthenticated. Reveals only what the owner chose to show; nothing at all unless enabled. */
export function publicRoutes(opts: { limitless?: boolean } = {}) {
  const r = Router();
  const limiter = opts.limitless ? (_a: any, _b: any, n: any) => n() : rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false });
  r.get("/emergency/:token", limiter, handler(async (req, res) => {
    const token = String(req.params.token);
    if (!/^[a-f0-9]{48}$/.test(token)) throw notFound();
    const p = await H.EmergencyProfile.findOne({ tokenHash: hashToken(token), enabled: true }).lean();
    if (!p) throw notFound();
    const m = await FamilyMember.findById(p.memberId).select("fullName bloodGroup dateOfBirth").lean();
    if (!m) throw notFound();
    const show = p.show ?? ({} as any);
    const [allergies, conditions, meds] = await Promise.all([
      show.allergies ? H.Allergy.find({ memberId: p.memberId }).select("allergen severity reaction").lean() : [],
      show.conditions ? H.MedicalCondition.find({ memberId: p.memberId, isActive: true }).select("name").lean() : [],
      show.medications ? H.Medication.find({ memberId: p.memberId, status: "active" }).select("name strength").lean() : [],
    ]);
    await H.EmergencyAccessLog.create({ memberId: p.memberId, ipHash: hashToken(`${req.ip}`), userAgent: String(req.headers["user-agent"] ?? "").slice(0, 200) });
    res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
    res.json({
      name: m.fullName,
      bloodGroup: show.bloodGroup ? m.bloodGroup ?? null : null,
      allergies: allergies.map((a: any) => ({ allergen: a.allergen, severity: a.severity, reaction: a.reaction ?? null })),
      conditions: conditions.map((c: any) => c.name),
      medications: meds.map((x: any) => (x.strength ? `${x.name} ${x.strength}` : x.name)),
      contacts: show.contacts ? p.contacts ?? [] : [],
      note: p.note ?? null,
    });
  }));
  return r;
}

// ------------------------------------------------------------------ dashboard, notifications, account
export function platformRoutes(auth: AuthService, storage: Storage) {
  const r = Router();
  r.use("/dashboard", requireAuth(auth));
  r.use("/notifications", requireAuth(auth));
  r.use("/account", requireAuth(auth));

  r.get("/dashboard", handler(async (req, res) => {
    const ids = await accessibleMemberIds(uid(req));
    const members = await FamilyMember.find({ _id: { $in: ids } }).select("fullName relationship").lean();
    const now = new Date();
    const [appts, recent, lowMeds, unread, activeMeds] = await Promise.all([
      H.Appointment.find({ memberId: { $in: ids }, status: "scheduled", scheduledAt: { $gte: now } }).sort({ scheduledAt: 1 }).limit(5).lean(),
      H.MedicalRecord.find({ memberId: { $in: ids } }).select("title recordType recordDate memberId").sort({ recordDate: -1 }).limit(5).lean(),
      H.Medication.find({ memberId: { $in: ids }, status: "active", stockQuantity: { $ne: null } }).select("name stockQuantity doseAmount schedules refillThresholdDays memberId").lean(),
      H.Notification.countDocuments({ userId: uid(req), readAt: { $exists: false } }),
      H.Medication.aggregate([{ $match: { memberId: { $in: ids.map((i) => new Types.ObjectId(i)) }, status: "active" } }, { $group: { _id: "$memberId", n: { $sum: 1 } } }]),
    ]);
    const { predictRefill } = await import("@medibox/shared/utils");
    const today = now.toISOString().slice(0, 10);
    const needRefill = lowMeds
      .map((m: any) => ({ m, p: predictRefill(m.stockQuantity, m.doseAmount ?? 1, (m.schedules ?? []).map((s: any) => ({ id: String(s._id), medication_id: String(m._id), frequency: s.frequency, times: s.times ?? [], days_of_week: s.daysOfWeek ?? null, interval_days: s.intervalDays ?? null, start_date: "1970-01-01", end_date: null, timezone: s.timezone ?? "Asia/Dhaka", active: s.active !== false })), today, m.refillThresholdDays ?? 5) }))
      .filter((x) => x.p.needsRefill)
      .map((x) => ({ medicationId: String(x.m._id), memberId: String(x.m.memberId), name: x.m.name, daysRemaining: x.p.daysRemaining }));
    const nameOf = new Map(members.map((m) => [String(m._id), m.fullName]));
    const medCount = new Map(activeMeds.map((x: any) => [String(x._id), x.n]));
    res.json({
      family: members.map((m) => ({ id: String(m._id), fullName: m.fullName, relationship: m.relationship, activeMedicines: medCount.get(String(m._id)) ?? 0 })),
      upcomingAppointments: appts.map((a) => ({ ...out(a), memberName: nameOf.get(String(a.memberId)) })),
      recentRecords: recent.map((a) => ({ ...out(a), memberName: nameOf.get(String(a.memberId)) })),
      refillAlerts: needRefill.map((x) => ({ ...x, memberName: nameOf.get(x.memberId) })),
      unreadNotifications: unread,
    });
  }));

  r.get("/notifications", handler(async (req, res) => {
    const items = await H.Notification.find({ userId: uid(req) }).sort({ createdAt: -1 }).limit(50).lean();
    res.json({ items: items.map(out) });
  }));
  r.post("/notifications/read-all", handler(async (req, res) => {
    await H.Notification.updateMany({ userId: uid(req), readAt: { $exists: false } }, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  }));
  r.post("/notifications/:id/read", handler(async (req, res) => {
    if (!isObjectId(String(req.params.id))) throw notFound();
    await H.Notification.updateOne({ _id: req.params.id, userId: uid(req) }, { $set: { readAt: new Date() } });
    res.json({ ok: true });
  }));

  /** Download everything the user owns (data portability). */
  r.get("/account/export", handler(async (req, res) => {
    const me = await User.findById(uid(req)).select("-tokenVersion").lean();
    const members = await FamilyMember.find({ ownerId: uid(req) }).lean();
    const ids = members.map((m) => m._id);
    const byMember = async (m: any) => m.find({ memberId: { $in: ids } }).lean();
    const data = {
      exportedAt: new Date().toISOString(), profile: me, familyMembers: members,
      records: await byMember(H.MedicalRecord), prescriptions: await byMember(H.Prescription), allergies: await byMember(H.Allergy),
      conditions: await byMember(H.MedicalCondition), visits: await byMember(H.DoctorVisit), labReports: await byMember(H.LabReport),
      medications: await byMember(H.Medication), medicationLogs: await byMember(H.MedicationLog), metrics: await byMember(H.HealthMetric),
      appointments: await byMember(H.Appointment), expenses: await byMember(H.HealthExpense),
    };
    res.set({ "Content-Disposition": 'attachment; filename="medibox-export.json"', "Cache-Control": "no-store" }).json(data);
  }));

  /** Permanent account deletion. Requires the password; removes all owned data and stored files. */
  r.post("/account/delete", validateBody(z.object({ password: z.string().min(1).max(128) })), handler(async (req, res) => {
    const u = await User.findById(uid(req)).select("+passwordHash");
    if (!u || !(await bcrypt.compare(req.body.password, u.passwordHash))) throw new HttpError(403, "wrong_password", "Password is incorrect");
    if (u.roles?.includes("super_admin")) throw badRequest("Super admin accounts cannot be self-deleted");
    const members = await FamilyMember.find({ ownerId: u._id }).select("_id").lean();
    for (const m of members) await purgeMemberData(String(m._id), storage);
    await CaregiverPermission.deleteMany({ caregiverUserId: u._id });
    await H.Notification.deleteMany({ userId: u._id });
    await AuthToken.deleteMany({ userId: u._id });
    await User.deleteOne({ _id: u._id });
    await audit(undefined, "account.delete", "user", String(u._id));
    res.status(204).end();
  }));
  return r;
}
