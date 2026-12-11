import { Router, type Request } from "express";
import bcrypt from "bcryptjs";
import { Types } from "mongoose";
import { z } from "zod";
import type { AuthService } from "../services/auth";
import { handler, requireAuth, requireRole, validateBody, type AuthedRequest } from "../middleware";
import { AuditLog, MedicalRecord, Allergy } from "../models/health";
import { FamilyMember } from "../models/family";
import { AuthToken, User } from "../models/user";
import { ORG_PERMISSIONS, ORG_TYPES, OrgAssignment, Organization, ScanJob } from "../models/platform";
import { audit, isObjectId } from "../services/access";
import { SETTING_DEFAULTS, allSettings, isSettingKey, setSetting, validateSetting } from "../services/settings";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";

const uid = (req: Request) => (req as AuthedRequest).userId;
const strongPw = z.string().min(12, "Use at least 12 characters").max(128).refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Use letters and numbers");
const page = (q: Request["query"]) => ({ page: Math.max(1, Number(q.page) || 1), limit: Math.min(100, Math.max(1, Number(q.limit) || 25)) });
const id = (v: unknown) => String(v);

const assignments = z.array(z.object({ orgId: z.string().refine(isObjectId, "Invalid organization"), permissions: z.array(z.enum(ORG_PERMISSIONS)).min(1) })).max(200);
const orgShape = {
  type: z.enum(ORG_TYPES), name: z.string().trim().min(1).max(200), address: z.string().trim().max(400).optional(),
  division: z.string().trim().max(60).optional(), district: z.string().trim().max(60).optional(), phone: z.string().trim().max(30).optional(),
  email: z.string().trim().toLowerCase().email().optional(), website: z.string().trim().url().max(300).optional(),
  openingHours: z.string().trim().max(300).optional(), services: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  emergency24h: z.boolean().optional(),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
};
const orgCreate = z.object({ ...orgShape, hoursVerified: z.boolean().optional(), status: z.enum(["active", "suspended"]).optional() });
const orgPatch = z.object(orgShape).partial().extend({ hoursVerified: z.boolean().optional(), status: z.enum(["active", "suspended"]).optional() }).strict();
// Fields only the Super Admin may change on an organisation.
const SUPER_ONLY_ORG_FIELDS = ["status", "hoursVerified", "type"];

const toGeo = (l?: { lat: number; lng: number }) => (l ? { type: "Point", coordinates: [l.lng, l.lat] } : undefined);
export const orgOut = (o: any, perms?: string[]) => ({
  id: String(o._id), type: o.type, name: o.name, address: o.address ?? null, division: o.division ?? null, district: o.district ?? null,
  phone: o.phone ?? null, email: o.email ?? null, website: o.website ?? null, openingHours: o.openingHours ?? null, hoursVerified: !!o.hoursVerified,
  services: o.services ?? [], emergency24h: !!o.emergency24h, status: o.status,
  location: o.location?.coordinates?.length ? { lng: o.location.coordinates[0], lat: o.location.coordinates[1] } : null,
  ...(perms ? { myPermissions: perms } : {}),
});

export function adminRoutes(auth: AuthService) {
  const r = Router();
  r.use(requireAuth(auth));
  const staff = requireRole("super_admin", "admin");
  const superOnly = requireRole("super_admin");

  /** Org-level authority check. Super admin: everything. Admin: only assigned orgs, only granted permissions. Otherwise 404 (no existence leak). */
  async function orgPerm(req: Request, orgId: string, need: "view" | "edit"): Promise<{ perms: string[]; isSuper: boolean }> {
    if (!isObjectId(orgId)) throw notFound();
    const me = await User.findById(uid(req)).select("roles").lean();
    if (me?.roles?.includes("super_admin")) return { perms: [...ORG_PERMISSIONS], isSuper: true };
    const a = await OrgAssignment.findOne({ userId: uid(req), orgId }).lean();
    if (!a) throw notFound();
    if (need === "edit" && !a.permissions.includes("edit")) throw forbidden("You can view this organization but not change it");
    return { perms: a.permissions as string[], isSuper: false };
  }

  r.get("/me", staff, handler(async (req, res) => {
    const me = await User.findById(uid(req)).select("email fullName roles mustChangePassword").lean();
    const as = await OrgAssignment.find({ userId: uid(req) }).lean();
    res.json({ user: { id: uid(req), email: me!.email, fullName: me!.fullName, roles: me!.roles }, assignedOrganizations: as.length });
  }));

  // ------------------------------------------------------------ organizations
  r.get("/organizations", staff, handler(async (req, res) => {
    const me = await User.findById(uid(req)).select("roles").lean();
    const isSuper = !!me?.roles?.includes("super_admin");
    const filter: Record<string, unknown> = {};
    let permsById = new Map<string, string[]>();
    if (!isSuper) {
      const as = await OrgAssignment.find({ userId: uid(req) }).lean();
      permsById = new Map(as.map((a) => [String(a.orgId), a.permissions as string[]]));
      filter._id = { $in: as.map((a) => a.orgId) };
    }
    if (typeof req.query.type === "string" && (ORG_TYPES as readonly string[]).includes(req.query.type)) filter.type = req.query.type;
    if (typeof req.query.q === "string" && req.query.q.trim()) filter.$text = { $search: req.query.q.trim().slice(0, 100) };
    const { page: p, limit } = page(req.query);
    const [items, total] = await Promise.all([Organization.find(filter).sort({ name: 1 }).skip((p - 1) * limit).limit(limit).lean(), Organization.countDocuments(filter)]);
    res.json({ items: items.map((o) => orgOut(o, isSuper ? [...ORG_PERMISSIONS] : permsById.get(String(o._id)))), total, page: p, limit });
  }));

  r.post("/organizations", superOnly, validateBody(orgCreate), handler(async (req, res) => {
    const { location, ...rest } = req.body;
    const o = await Organization.create({ ...rest, ...(location ? { location: toGeo(location) } : {}), createdBy: uid(req) });
    await audit(uid(req), "org.create", "organization", String(o._id));
    res.status(201).json({ item: orgOut(o.toObject()) });
  }));

  r.get("/organizations/:id", staff, handler(async (req, res) => {
    const { perms } = await orgPerm(req, id(req.params.id), "view");
    const o = await Organization.findById(req.params.id).lean();
    if (!o) throw notFound();
    res.json({ item: orgOut(o, perms) });
  }));

  r.patch("/organizations/:id", staff, validateBody(orgPatch), handler(async (req, res) => {
    const { isSuper, perms } = await orgPerm(req, id(req.params.id), "edit");
    const { location, ...rest } = req.body;
    if (!isSuper && Object.keys(rest).some((k) => SUPER_ONLY_ORG_FIELDS.includes(k))) throw forbidden("Only the Super Admin can change type, status or verification");
    const set: Record<string, unknown> = { ...rest };
    if (location) set.location = toGeo(location);
    // Changed hours are no longer "verified" until the Super Admin re-verifies them.
    if (!isSuper && rest.openingHours !== undefined) set.hoursVerified = false;
    const o = await Organization.findByIdAndUpdate(req.params.id, { $set: set }, { new: true, runValidators: true }).lean();
    if (!o) throw notFound();
    await audit(uid(req), "org.update", "organization", id(req.params.id));
    res.json({ item: orgOut(o, perms) });
  }));

  r.delete("/organizations/:id", superOnly, handler(async (req, res) => {
    if (!isObjectId(id(req.params.id))) throw notFound();
    const o = await Organization.findByIdAndDelete(req.params.id).lean();
    if (!o) throw notFound();
    await OrgAssignment.deleteMany({ orgId: o._id });
    await audit(uid(req), "org.delete", "organization", id(req.params.id));
    res.status(204).end();
  }));

  r.get("/organizations/:id/admins", superOnly, handler(async (req, res) => {
    if (!isObjectId(id(req.params.id))) throw notFound();
    const as = await OrgAssignment.find({ orgId: req.params.id }).lean();
    const users = await User.find({ _id: { $in: as.map((a) => a.userId) } }).select("email fullName status").lean();
    const u = new Map(users.map((x) => [String(x._id), x]));
    res.json({ admins: as.map((a) => ({ id: String(a.userId), email: u.get(String(a.userId))?.email, fullName: u.get(String(a.userId))?.fullName, permissions: a.permissions })) });
  }));

  // ------------------------------------------------------------ admin accounts (Super Admin only)
  async function adminView(u: any) {
    const as = await OrgAssignment.find({ userId: u._id }).lean();
    const orgs = await Organization.find({ _id: { $in: as.map((a) => a.orgId) } }).select("name type").lean();
    const o = new Map(orgs.map((x) => [String(x._id), x]));
    return {
      id: String(u._id), email: u.email, fullName: u.fullName, status: u.status, mustChangePassword: !!u.mustChangePassword, createdAt: u.createdAt,
      assignments: as.map((a) => ({ orgId: String(a.orgId), name: o.get(String(a.orgId))?.name ?? "(deleted)", type: o.get(String(a.orgId))?.type, permissions: a.permissions })),
    };
  }
  async function validateOrgs(list: z.infer<typeof assignments>) {
    const ids = [...new Set(list.map((a) => a.orgId))];
    if (ids.length !== list.length) throw badRequest("Duplicate organization in assignments");
    if ((await Organization.countDocuments({ _id: { $in: ids } })) !== ids.length) throw badRequest("One or more organizations do not exist");
  }
  async function setAssignments(userId: string, list: z.infer<typeof assignments>, by: string) {
    await OrgAssignment.deleteMany({ userId });
    if (list.length) await OrgAssignment.insertMany(list.map((a) => ({ userId, orgId: a.orgId, permissions: a.permissions, assignedBy: by })));
  }

  r.get("/admins", superOnly, handler(async (_req, res) => {
    const users = await User.find({ roles: "admin" }).sort({ createdAt: -1 }).limit(500).lean();
    res.json({ admins: await Promise.all(users.map(adminView)) });
  }));

  r.post("/admins", superOnly, validateBody(z.object({
    email: z.string().trim().toLowerCase().email().max(254), fullName: z.string().trim().min(1).max(100),
    temporaryPassword: strongPw, assignments: assignments.default([]),
  })), handler(async (req, res) => {
    if (await User.exists({ email: req.body.email })) throw conflict("An account with this email already exists");
    await validateOrgs(req.body.assignments);
    const u = await User.create({
      email: req.body.email, fullName: req.body.fullName, roles: ["admin"], preferredLanguage: "en", onboardingCompleted: true,
      passwordHash: await bcrypt.hash(req.body.temporaryPassword, 12), mustChangePassword: true, createdBy: uid(req),
    });
    await setAssignments(String(u._id), req.body.assignments, uid(req));
    await audit(uid(req), "admin.create", "user", String(u._id));
    res.status(201).json({ admin: await adminView(u.toObject()) });
  }));

  async function targetAdmin(idv: string) {
    if (!isObjectId(idv)) throw notFound();
    const u = await User.findById(idv);
    if (!u || !u.roles.includes("admin") || u.roles.includes("super_admin")) throw notFound(); // super admins can never be managed here
    return u;
  }

  r.patch("/admins/:id", superOnly, validateBody(z.object({
    status: z.enum(["active", "suspended"]), fullName: z.string().trim().min(1).max(100), resetPassword: strongPw,
  }).partial().strict()), handler(async (req, res) => {
    const u = await targetAdmin(id(req.params.id));
    if (req.body.fullName) u.fullName = req.body.fullName;
    if (req.body.status) u.status = req.body.status;
    if (req.body.resetPassword) { u.passwordHash = await bcrypt.hash(req.body.resetPassword, 12); u.mustChangePassword = true; }
    if (req.body.status === "suspended" || req.body.resetPassword) { u.tokenVersion += 1; await AuthToken.deleteMany({ userId: u._id }); }
    await u.save();
    await audit(uid(req), "admin.update", "user", String(u._id));
    res.json({ admin: await adminView(u.toObject()) });
  }));

  r.put("/admins/:id/assignments", superOnly, validateBody(z.object({ assignments })), handler(async (req, res) => {
    const u = await targetAdmin(id(req.params.id));
    await validateOrgs(req.body.assignments);
    await setAssignments(String(u._id), req.body.assignments, uid(req));
    await audit(uid(req), "admin.assign", "user", String(u._id));
    res.json({ admin: await adminView(u.toObject()) });
  }));

  r.delete("/admins/:id", superOnly, handler(async (req, res) => {
    const u = await targetAdmin(id(req.params.id));
    await OrgAssignment.deleteMany({ userId: u._id });
    await AuthToken.deleteMany({ userId: u._id });
    await User.deleteOne({ _id: u._id });
    await audit(uid(req), "admin.delete", "user", String(u._id));
    res.status(204).end();
  }));

  // ------------------------------------------------------------ platform users (no medical data is ever exposed)
  r.get("/users", superOnly, handler(async (req, res) => {
    const { page: p, limit } = page(req.query);
    const filter: Record<string, unknown> = { roles: { $size: 0 } };
    if (typeof req.query.q === "string" && req.query.q.trim()) filter.email = { $regex: `^${req.query.q.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, "")}` };
    const [items, total] = await Promise.all([User.find(filter).sort({ createdAt: -1 }).skip((p - 1) * limit).limit(limit).select("email fullName status createdAt").lean(), User.countDocuments(filter)]);
    res.json({ items: items.map((u) => ({ id: String(u._id), email: u.email, fullName: u.fullName, status: u.status, createdAt: u.createdAt })), total, page: p, limit });
  }));

  r.patch("/users/:id/status", superOnly, validateBody(z.object({ status: z.enum(["active", "suspended"]) })), handler(async (req, res) => {
    if (!isObjectId(id(req.params.id))) throw notFound();
    const u = await User.findOne({ _id: req.params.id, roles: { $size: 0 } }); // only regular users via this route
    if (!u) throw notFound();
    u.status = req.body.status;
    if (req.body.status === "suspended") { u.tokenVersion += 1; await AuthToken.deleteMany({ userId: u._id }); }
    await u.save();
    await audit(uid(req), `user.${req.body.status}`, "user", String(u._id));
    res.json({ ok: true });
  }));

  // ------------------------------------------------------------ statistics, audit log, settings
  r.get("/stats", superOnly, handler(async (_req, res) => {
    const d = (n: number) => new Date(Date.now() - n * 86_400_000);
    const [users, newUsers7, newUsers30, admins, members, records, orgsByType, scans, active7] = await Promise.all([
      User.countDocuments({ roles: { $size: 0 } }), User.countDocuments({ roles: { $size: 0 }, createdAt: { $gte: d(7) } }), User.countDocuments({ roles: { $size: 0 }, createdAt: { $gte: d(30) } }),
      User.countDocuments({ roles: "admin" }), FamilyMember.countDocuments(), MedicalRecord.countDocuments(),
      Organization.aggregate([{ $group: { _id: "$type", n: { $sum: 1 } } }]),
      ScanJob.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
      AuditLog.distinct("actorId", { createdAt: { $gte: d(7) } }),
    ]);
    void Allergy;
    res.json({
      users, newUsers7, newUsers30, admins, familyMembers: members, records, activeActors7: active7.length,
      organizationsByType: Object.fromEntries(orgsByType.map((x) => [x._id, x.n])),
      scansByStatus: Object.fromEntries(scans.map((x) => [x._id, x.n])),
    });
  }));

  r.get("/audit", superOnly, handler(async (req, res) => {
    const { page: p, limit } = page(req.query);
    const filter: Record<string, unknown> = {};
    if (typeof req.query.action === "string" && /^[a-z_.]{1,40}$/.test(req.query.action)) filter.action = { $regex: `^${req.query.action.replace(/\./g, "\\.")}` };
    const [items, total] = await Promise.all([AuditLog.find(filter).sort({ createdAt: -1 }).skip((p - 1) * limit).limit(limit).lean(), AuditLog.countDocuments(filter)]);
    const actors = await User.find({ _id: { $in: items.map((i) => i.actorId).filter(Boolean) } }).select("email").lean();
    const em = new Map(actors.map((a) => [String(a._id), a.email]));
    res.json({ items: items.map((i) => ({ id: String(i._id), at: i.createdAt, actor: i.actorId ? em.get(String(i.actorId)) ?? "(deleted)" : "system", action: i.action, entity: i.entity ?? null, entityId: i.entityId ?? null })), total, page: p, limit });
  }));

  r.get("/settings", superOnly, handler(async (_req, res) => { res.json({ settings: await allSettings() }); }));
  r.put("/settings", superOnly, validateBody(z.record(z.string(), z.union([z.boolean(), z.string().max(40), z.number()]))), handler(async (req, res) => {
    const entries = Object.entries(req.body as Record<string, unknown>);
    for (const [k, v] of entries) {  // validate everything first so a bad value never leaves a half-applied update
      if (!isSettingKey(k)) throw badRequest(`Unknown setting: ${k}`);
      if (!validateSetting(k, v).success) throw badRequest(`Invalid value for ${k}`);
    }
    for (const [k, v] of entries) {
      await setSetting(k as any, v, uid(req));
      await audit(uid(req), "settings.update", "setting", k);
    }
    res.json({ settings: await allSettings(), available: Object.keys(SETTING_DEFAULTS) });
  }));
  void Types;
  return r;
}
