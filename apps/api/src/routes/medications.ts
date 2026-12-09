import { Router, type Request } from "express";
import { z } from "zod";
import { Types } from "mongoose";
import { expandSchedules, predictRefill, type ScheduleLike } from "@medibox/shared/utils";
import { handler, validateBody, type AuthedRequest } from "../middleware";
import { LEVEL, audit, isObjectId, requireMemberAccess } from "../services/access";
import { Medication, MedicationLog, Prescription } from "../models/health";
import { FREQUENCIES, DOSE_STATUSES, MEDICATION_STATUSES } from "../lib/enums";
import { badRequest, notFound } from "../lib/errors";
import { out } from "./member-resources";

const uid = (req: Request) => (req as AuthedRequest).userId;
const mid = (req: Request) => String(req.params.memberId);
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const scheduleIn = z
  .object({
    frequency: z.enum(FREQUENCIES),
    times: z.array(hhmm).max(8).default([]),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).optional(),
    intervalDays: z.number().int().min(1).max(90).optional(),
    timezone: z.string().max(64).default("Asia/Dhaka"),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().optional(),
    active: z.boolean().default(true),
  })
  .superRefine((s, ctx) => {
    // Same rules the Postgres CHECK constraints enforced.
    if (s.frequency !== "as_needed" && (s.times.length < 1 || s.times.length > 8)) ctx.addIssue({ code: "custom", message: "1–8 dose times required", path: ["times"] });
    if (s.frequency === "specific_days" && !(s.daysOfWeek?.length)) ctx.addIssue({ code: "custom", message: "Choose at least one day", path: ["daysOfWeek"] });
    if (s.frequency === "interval" && !s.intervalDays) ctx.addIssue({ code: "custom", message: "Interval days required", path: ["intervalDays"] });
    if (s.endDate && s.startDate && s.endDate < s.startDate) ctx.addIssue({ code: "custom", message: "End date before start date", path: ["endDate"] });
  });

const medShape = {
  name: z.string().trim().min(1).max(200),
  genericName: z.string().trim().max(200).optional(),
  strength: z.string().trim().max(60).optional(),
  dosageForm: z.string().trim().max(60).optional(),
  doseAmount: z.number().min(0.01).max(1000).default(1),
  doseUnit: z.string().trim().max(30).default("tablet"),
  instructions: z.string().trim().max(500).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  status: z.enum(MEDICATION_STATUSES).optional(),
  stockQuantity: z.number().min(0).max(100000).optional(),
  refillThresholdDays: z.number().int().min(0).max(90).optional(),
  expiryDate: z.coerce.date().optional(),
  schedules: z.array(scheduleIn).max(6).default([]),
  prescriptionId: z.string().refine(isObjectId, "Invalid prescription").optional(),
};
const createBody = z.object(medShape).refine((m) => !m.endDate || !m.startDate || m.endDate >= m.startDate, "End date before start date");
const patchBody = z.object(medShape).partial().strict();
const logBody = z.object({
  scheduledFor: z.coerce.date(),
  status: z.enum(DOSE_STATUSES),
  note: z.string().max(500).optional(),
  scheduleId: z.string().optional(),
});

const dayIso = (d: Date | undefined | null) => (d ? new Date(d).toISOString().slice(0, 10) : "");
const toLike = (med: any, s: any): ScheduleLike => ({
  id: String(s._id), medication_id: String(med._id), frequency: s.frequency, times: s.times ?? [],
  days_of_week: s.daysOfWeek?.length ? s.daysOfWeek : null, interval_days: s.intervalDays ?? null,
  start_date: dayIso(s.startDate) || dayIso(med.startDate) || dayIso(med.createdAt), end_date: dayIso(s.endDate) || null,
  timezone: s.timezone || "Asia/Dhaka", active: s.active !== false,
});

function medOut(med: any) {
  const today = new Date().toISOString().slice(0, 10);
  const refill = predictRefill(med.stockQuantity ?? null, med.doseAmount ?? 1, (med.schedules ?? []).map((s: any) => toLike(med, s)), today, med.refillThresholdDays ?? 5);
  return { ...out(med), schedules: (med.schedules ?? []).map(out), refill };
}

export function medicationRoutes() {
  const r = Router({ mergeParams: true });

  r.get("/medications", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const filter: Record<string, unknown> = { memberId: mid(req) };
    if (typeof req.query.status === "string") filter.status = req.query.status;
    const items = await Medication.find(filter).sort({ status: 1, name: 1 }).limit(200).lean();
    res.json({ items: items.map(medOut) });
  }));

  r.post("/medications", validateBody(createBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    if (req.body.prescriptionId && !(await Prescription.exists({ _id: req.body.prescriptionId, memberId: mid(req), extractionStatus: "confirmed" }))) throw badRequest("Prescription not found or not confirmed");
    const doc = await Medication.create({ ...req.body, memberId: mid(req), createdBy: uid(req) });
    await audit(uid(req), "medications.create", "medications", String(doc._id), mid(req));
    res.status(201).json({ item: medOut(doc.toObject()) });
  }));

  r.get("/medications/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const doc = isObjectId(String(req.params.id)) ? await Medication.findOne({ _id: req.params.id, memberId: mid(req) }).lean() : null;
    if (!doc) throw notFound();
    res.json({ item: medOut(doc) });
  }));

  // Schedules can be edited in place (delete + re-add is not required).
  r.patch("/medications/:id", validateBody(patchBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    if (!isObjectId(String(req.params.id))) throw notFound();
    const cur = await Medication.findOne({ _id: req.params.id, memberId: mid(req) }).lean();
    if (!cur) throw notFound();
    const s = req.body.startDate ?? cur.startDate, e = req.body.endDate ?? cur.endDate;
    if (s && e && e < s) throw badRequest("End date before start date");
    const doc = await Medication.findOneAndUpdate({ _id: req.params.id, memberId: mid(req) }, { $set: req.body }, { new: true, runValidators: true }).lean();
    res.json({ item: medOut(doc) });
  }));

  r.delete("/medications/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.manager);
    if (!isObjectId(String(req.params.id))) throw notFound();
    const doc = await Medication.findOneAndDelete({ _id: req.params.id, memberId: mid(req) }).lean();
    if (!doc) throw notFound();
    await MedicationLog.deleteMany({ medicationId: doc._id });
    await audit(uid(req), "medications.delete", "medications", String(doc._id), mid(req));
    res.status(204).end();
  }));

  /**
   * Mark a dose taken/skipped/missed. Idempotent per (medication, scheduledFor) — safe to retry
   * (e.g. offline sync). Port of medication_logs_before + medication_logs_stock triggers.
   */
  r.post("/medications/:id/logs", validateBody(logBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    if (!isObjectId(String(req.params.id))) throw notFound();
    const med = await Medication.findOne({ _id: req.params.id, memberId: mid(req) }).select("doseAmount").lean();
    if (!med) throw notFound();
    const { scheduledFor, status, note } = req.body;
    if (scheduledFor.getTime() > Date.now() + 36 * 3600_000) throw badRequest("Cannot log a dose that far in the future");
    const prev = await MedicationLog.findOneAndUpdate(
      { medicationId: med._id, scheduledFor },
      { $set: { status, note, memberId: mid(req), loggedBy: uid(req), doseAmount: med.doseAmount, takenAt: status === "taken" ? new Date() : undefined },
        ...(status !== "taken" ? { $unset: { takenAt: 1 } } : {}) },
      { upsert: true, new: false, setDefaultsOnInsert: true },
    ).lean();
    const dose = med.doseAmount ?? 0;
    const delta = (prev?.status === "taken" ? dose : 0) - (status === "taken" ? dose : 0);
    if (delta !== 0) {
      await Medication.updateOne({ _id: med._id, stockQuantity: { $type: "number" } }, [
        { $set: { stockQuantity: { $max: [0, { $add: ["$stockQuantity", delta] }] } } },
      ]);
    }
    const log = await MedicationLog.findOne({ medicationId: med._id, scheduledFor }).lean();
    res.status(prev ? 200 : 201).json({ log: out(log) });
  }));

  /** Expected doses for a date range, merged with what was logged. */
  r.get("/doses", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const from = iso.safeParse(req.query.from);
    const to = iso.safeParse(req.query.to ?? req.query.from);
    if (!from.success || !to.success) throw badRequest("from/to must be YYYY-MM-DD");
    if ((+new Date(to.data) - +new Date(from.data)) / 86_400_000 > 31) throw badRequest("Range too large (max 31 days)");
    const meds = await Medication.find({ memberId: mid(req), status: "active" }).lean();
    const byId = new Map(meds.map((m) => [String(m._id), m]));
    const doses = expandSchedules(meds.flatMap((m) => (m.schedules ?? []).map((s: any) => toLike(m, s))), from.data, to.data);
    const logs = await MedicationLog.find({
      memberId: mid(req), scheduledFor: { $gte: new Date(+new Date(from.data) - 86_400_000), $lte: new Date(+new Date(to.data) + 2 * 86_400_000) },
    }).lean();
    const logKey = new Map(logs.map((l) => [`${l.medicationId}|${l.scheduledFor.toISOString()}`, l]));
    res.json({
      doses: doses.map((d) => {
        const m = byId.get(d.medicationId)!;
        const l = logKey.get(`${d.medicationId}|${d.at.toISOString()}`);
        return {
          medicationId: d.medicationId, name: m.name, strength: m.strength ?? null, doseAmount: m.doseAmount, doseUnit: m.doseUnit,
          scheduledFor: d.at.toISOString(), localDate: d.localDate, localTime: d.localTime,
          status: l?.status ?? (d.at.getTime() < Date.now() - 2 * 3600_000 ? "overdue" : "pending"),
          logged: !!l,
        };
      }),
    });
  }));

  r.get("/adherence", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const days = Math.min(365, Math.max(1, Number(req.query.days) || 30));
    const rows = await MedicationLog.aggregate([
      { $match: { memberId: new Types.ObjectId(mid(req)), scheduledFor: { $gte: new Date(Date.now() - days * 86_400_000) } } },
      { $group: { _id: "$status", n: { $sum: 1 } } },
    ]);
    const c: Record<string, number> = { taken: 0, skipped: 0, missed: 0 };
    for (const x of rows) c[x._id] = x.n;
    const total = c.taken! + c.skipped! + c.missed!;
    res.json({ days, ...c, total, adherencePercent: total ? Math.round((c.taken! / total) * 100) : null });
  }));
  return r;
}
