import { Router, type Request } from "express";
import express from "express";
import { z, type ZodObject, type ZodRawShape } from "zod";
import type { Model } from "mongoose";
import { flagLabValue, normaliseTestName } from "@medibox/shared/utils";
import type { Storage } from "../services/storage";
import { sniffMime } from "../services/storage";
import { handler, validateBody, type AuthedRequest } from "../middleware";
import { LEVEL, audit, isObjectId, requireMemberAccess } from "../services/access";
import * as H from "../models/health";
import { ScanJob } from "../models/platform";
import * as E from "../lib/enums";
import { badRequest, notFound } from "../lib/errors";

const uid = (req: Request) => (req as AuthedRequest).userId;
const mid = (req: Request) => String(req.params.memberId);

const date = z.coerce.date();
const optDate = date.optional();
const text = (max: number) => z.string().trim().max(max);

interface ResourceOpts<T extends ZodRawShape> {
  path: string;
  model: Model<any>;
  shape: T;
  sort: Record<string, 1 | -1>;
  /** Query-string filters that may be applied (exact match on string values only). */
  filters?: string[];
  /** Date field + from/to query params. */
  dateField?: string;
  textSearch?: boolean;
  /** Extra cross-field validation; return an error message or undefined. */
  check?: (d: any) => string | undefined;
  /** Server-side derived fields (never client-controlled). */
  prepare?: (d: any, req: Request) => any;
  noPatch?: boolean;
  /** Called before the document is removed (e.g. to delete stored files). */
  onDelete?: (doc: any) => Promise<void>;
  audit?: string;
}

/**
 * One factory for every member-scoped collection so authorization is identical everywhere:
 *   list/get → viewer · create/update → editor · delete → manager.
 * Every query is scoped by the memberId from the URL (which was just authorized), so a valid
 * document id belonging to another member can never be read or modified (no IDOR).
 */
function memberResource<T extends ZodRawShape>(o: ResourceOpts<T>) {
  const r = Router({ mergeParams: true });
  const schema: ZodObject<T> = z.object(o.shape);
  const patchSchema = schema.partial();
  const run = (d: any) => {
    const msg = o.check?.(d);
    if (msg) throw badRequest(msg);
  };

  r.get("/", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const q = req.query;
    const filter: Record<string, unknown> = { memberId: mid(req) };
    for (const f of o.filters ?? []) {
      const v = q[f];
      if (typeof v === "string" && v) filter[f] = v; // strings only: blocks {"$ne":..} operator injection
    }
    if (o.dateField) {
      const range: Record<string, Date> = {};
      if (typeof q.from === "string" && !Number.isNaN(Date.parse(q.from))) range.$gte = new Date(q.from);
      if (typeof q.to === "string" && !Number.isNaN(Date.parse(q.to))) range.$lte = new Date(q.to);
      if (Object.keys(range).length) filter[o.dateField] = range;
    }
    if (o.textSearch && typeof q.q === "string" && q.q.trim()) filter.$text = { $search: q.q.trim().slice(0, 100) };
    const limit = Math.min(100, Math.max(1, Number(q.limit) || 25));
    const page = Math.max(1, Number(q.page) || 1);
    const [items, total] = await Promise.all([
      o.model.find(filter).sort(o.sort).skip((page - 1) * limit).limit(limit).lean(),
      o.model.countDocuments(filter),
    ]);
    res.json({ items: items.map(out), total, page, limit });
  }));

  r.post("/", validateBody(schema), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    run(req.body);
    const data = o.prepare ? o.prepare(req.body, req) : req.body;
    const doc = await o.model.create({ ...data, memberId: mid(req), createdBy: uid(req) });
    await audit(uid(req), `${o.audit ?? o.path}.create`, o.path, String(doc._id), mid(req));
    res.status(201).json({ item: out(doc.toObject()) });
  }));

  r.get("/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const doc = isObjectId(String(req.params.id)) ? await o.model.findOne({ _id: req.params.id, memberId: mid(req) }).lean() : null;
    if (!doc) throw notFound();
    res.json({ item: out(doc) });
  }));

  if (!o.noPatch) {
    r.patch("/:id", validateBody(patchSchema), handler(async (req, res) => {
      await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
      if (!isObjectId(String(req.params.id))) throw notFound();
      const cur = await o.model.findOne({ _id: req.params.id, memberId: mid(req) }).lean();
      if (!cur) throw notFound();
      run({ ...cur, ...req.body });
      const data = o.prepare ? o.prepare({ ...cur, ...req.body }, req) : req.body;
      const patch = o.prepare ? pick(data, Object.keys(req.body)) : req.body;
      const derived = o.prepare ? derivedOnly(data, cur, patch) : {};
      const doc = await o.model.findOneAndUpdate({ _id: req.params.id, memberId: mid(req) }, { $set: { ...patch, ...derived } }, { new: true, runValidators: true }).lean();
      res.json({ item: out(doc) });
    }));
  }

  r.delete("/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.manager);
    if (!isObjectId(String(req.params.id))) throw notFound();
    const doc = await o.model.findOneAndDelete({ _id: req.params.id, memberId: mid(req) }).lean();
    if (!doc) throw notFound();
    await o.onDelete?.(doc);
    await audit(uid(req), `${o.audit ?? o.path}.delete`, o.path, String(req.params.id), mid(req));
    res.status(204).end();
  }));
  return { path: o.path, router: r };
}

const pick = (obj: any, keys: string[]) => Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
/** Derived fields that changed because of prepare() (e.g. lab flags) but were not sent by the client. */
const derivedOnly = (data: any, cur: any, patch: any) => {
  const d: any = {};
  for (const k of Object.keys(data)) if (!(k in patch) && JSON.stringify(data[k]) !== JSON.stringify(cur[k]) && k !== "_id") d[k] = data[k];
  return d;
};
/** Public shape: id instead of _id/__v, memberId as string. */
export function out(d: any): any {
  if (!d) return d;
  const { _id, __v, ...rest } = d;
  // Embedded subdocuments (lab results, schedules, prescription items) get plain string ids too.
  for (const [k, v] of Object.entries(rest)) {
    if (Array.isArray(v) && v.length && v.every((x) => x && typeof x === "object" && "_id" in x)) rest[k] = v.map(out);
  }
  return { id: String(_id), ...rest, memberId: rest.memberId ? String(rest.memberId) : undefined };
}

// ------------------------------------------------------------------ resource definitions

const METRIC_RANGE: Record<string, [number, number]> = {
  weight: [0.5, 400], height: [30, 250], blood_pressure: [50, 300], blood_glucose: [1, 50],
  heart_rate: [20, 250], spo2: [50, 100], temperature: [90, 110],
};

const labResult = z.object({
  testName: text(200).min(1),
  valueNumeric: z.number().nullable().optional(),
  valueText: text(200).optional(),
  unit: text(40).optional(),
  refLow: z.number().nullable().optional(),
  refHigh: z.number().nullable().optional(),
  refText: text(100).optional(),
});
type LabResultIn = z.infer<typeof labResult>;
/** Flags are always computed from the supplied reference range; originals are never altered. */
const prepareLab = (d: any) => ({
  ...d,
  extractionStatus: "confirmed",
  confirmedAt: d.confirmedAt ?? new Date(),
  results: (d.results ?? []).map((r: LabResultIn & { userCorrected?: boolean }) => ({
    ...r,
    testKey: normaliseTestName(r.testName),
    flag: flagLabValue({ value: r.valueNumeric ?? null, refLow: r.refLow ?? null, refHigh: r.refHigh ?? null }),
  })),
});

export function memberResources(storage: Storage) {
  const resources = [
    memberResource({
      path: "records", model: H.MedicalRecord, sort: { recordDate: -1 }, filters: ["recordType"], dateField: "recordDate", textSearch: true,
      shape: {
        recordType: z.enum(E.RECORD_TYPES), title: text(200).min(1), description: text(2000).optional(), recordDate: date,
        providerName: text(200).optional(), tags: z.array(text(40)).max(20).optional(), inOfflineWallet: z.boolean().optional(),
      },
      onDelete: async (d) => { if (d.file?.publicId && !(await ScanJob.exists({ "file.publicId": d.file.publicId }))) await storage.remove(d.file); },
    }),
    memberResource({
      path: "prescriptions", model: H.Prescription, sort: { issuedDate: -1 },
      shape: {
        doctorName: text(120).optional(), doctorSpecialty: text(120).optional(), chamber: text(200).optional(), issuedDate: optDate,
        advice: text(2000).optional(), followUp: text(500).optional(),
        items: z.array(z.object({
          medicineName: text(200).min(1), strength: text(60).optional(), dosageForm: text(60).optional(), dose: text(60).optional(),
          dosePattern: z.string().regex(/^[0-9]+(\.[0-9]+)?(\+[0-9]+(\.[0-9]+)?){2,3}$/).optional(),
          frequencyText: text(100).optional(), timing: z.enum(["before_meal", "after_meal", "with_meal", "any"]).optional(),
          durationDays: z.number().int().min(1).max(3650).optional(), instructions: text(500).optional(),
        })).max(40).default([]),
      },
      // Entered by the user themselves → counts as user-confirmed. (AI-extracted data will use needs_review.)
      prepare: (d) => ({ ...d, extractionStatus: "confirmed", confirmedAt: d.confirmedAt ?? new Date(),
        items: (d.items ?? []).map((i: any) => ({ ...i, userVerified: true })) }),
    }),
    memberResource({
      path: "allergies", model: H.Allergy, sort: { createdAt: -1 },
      shape: { allergen: text(120).min(1), allergenType: z.enum(E.ALLERGEN_TYPES), reaction: text(300).optional(), severity: z.enum(E.ALLERGY_SEVERITIES), notedDate: optDate },
    }),
    memberResource({
      path: "conditions", model: H.MedicalCondition, sort: { createdAt: -1 }, filters: ["kind"],
      shape: { name: text(200).min(1), kind: z.enum(E.CONDITION_KINDS), diagnosedDate: optDate, resolvedDate: optDate, isActive: z.boolean().optional(), notes: text(1000).optional() },
      check: (d) => (d.resolvedDate && d.diagnosedDate && new Date(d.resolvedDate) < new Date(d.diagnosedDate) ? "Resolved date cannot be before diagnosed date" : undefined),
    }),
    memberResource({
      path: "visits", model: H.DoctorVisit, sort: { visitDate: -1 }, dateField: "visitDate",
      shape: { doctorName: text(120).min(1), specialty: text(120).optional(), facilityName: text(200).optional(), visitDate: date, reason: text(500).optional(), notes: text(2000).optional(), followUpDate: optDate, fee: z.number().min(0).max(10_000_000).optional() },
    }),
    memberResource({
      path: "appointments", model: H.Appointment, sort: { scheduledAt: 1 }, filters: ["status"], dateField: "scheduledAt",
      shape: {
        doctorName: text(120).min(1), specialty: text(120).optional(), facilityName: text(200).optional(), scheduledAt: date,
        reason: text(500).optional(), questions: z.array(text(300)).max(30).optional(), notes: text(2000).optional(),
        status: z.enum(E.APPOINTMENT_STATUSES).optional(), reminderMinutesBefore: z.number().int().min(0).max(10080).optional(),
      },
    }),
    memberResource({
      path: "metrics", model: H.HealthMetric, sort: { measuredAt: -1 }, filters: ["metricType"], dateField: "measuredAt", noPatch: true,
      shape: {
        metricType: z.enum(E.METRIC_TYPES), value: z.number(), value2: z.number().optional(), unit: text(20).min(1),
        context: z.enum(["fasting", "after_meal", "random", "resting", "other"]).optional(), measuredAt: date, note: text(500).optional(),
      },
      check: (d) => {
        const [lo, hi] = METRIC_RANGE[d.metricType] ?? [-Infinity, Infinity];
        if (d.value < lo || d.value > hi) return `Value out of plausible range (${lo}–${hi})`;
        if (d.metricType === "blood_pressure" && !(d.value2 !== undefined && d.value2 < d.value)) return "Blood pressure needs a diastolic value lower than systolic";
        if (new Date(d.measuredAt) > new Date(Date.now() + 5 * 60_000)) return "Measurement time cannot be in the future";
      },
    }),
    memberResource({
      path: "goals", model: H.HealthGoal, sort: { createdAt: -1 },
      shape: { metricType: z.enum(E.METRIC_TYPES), targetValue: z.number(), targetDate: optDate, reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(), active: z.boolean().optional() },
    }),
    memberResource({
      path: "expenses", model: H.HealthExpense, sort: { spentOn: -1 }, filters: ["category"], dateField: "spentOn",
      shape: { category: z.enum(E.EXPENSE_CATEGORIES), amount: z.number().min(0).max(100_000_000), currency: z.string().length(3).optional(), spentOn: date, description: text(300).optional() },
    }),
    memberResource({
      path: "labs", model: H.LabReport, sort: { reportDate: -1 }, dateField: "reportDate",
      shape: { labName: text(200).optional(), reportDate: optDate, results: z.array(labResult).min(1).max(200) },
      prepare: prepareLab,
    }),
  ];
  const r = Router({ mergeParams: true });
  for (const x of resources) r.use(`/${x.path}`, x.router);

  // ---------- record file upload/download (bytes in storage, key + metadata in MongoDB)
  r.put("/records/:id/file", express.raw({ type: () => true, limit: "10mb" }), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    const rec = isObjectId(String(req.params.id)) ? await H.MedicalRecord.findOne({ _id: req.params.id, memberId: mid(req) }) : null;
    if (!rec) throw notFound();
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || body.length === 0) throw badRequest("Empty upload");
    const mime = sniffMime(body);
    if (!mime) throw badRequest("Only JPEG, PNG, WebP or PDF files are allowed");
    const old = rec.file?.publicId ? { publicId: rec.file.publicId, resourceType: rec.file.resourceType as "image" | "raw" } : null;
    const stored = await storage.put(body, mime, `records/${mid(req)}`);
    rec.set("file", stored);
    await rec.save();
    if (old) await storage.remove(old).catch(() => undefined); // best effort; orphan is harmless (private asset)
    await audit(uid(req), "records.upload", "records", String(rec._id), mid(req));
    res.json({ file: { mimeType: mime, size: body.length } });
  }));

  r.get("/records/:id/file", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const rec = isObjectId(String(req.params.id)) ? await H.MedicalRecord.findOne({ _id: req.params.id, memberId: mid(req) }).lean() : null;
    if (!rec?.file?.publicId) throw notFound();
    const bytes = await storage.get({ publicId: rec.file.publicId, resourceType: rec.file.resourceType as "image" | "raw" });
    if (!bytes) throw notFound();
    await audit(uid(req), "records.download", "records", String(rec._id), mid(req));
    res.set({
      "Content-Type": rec.file.mimeType ?? "application/octet-stream",
      "Content-Disposition": `${req.query.download === "1" ? "attachment" : "inline"}; filename="record-${rec._id}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Type was verified from magic bytes at upload. Images get a locked-down CSP; the browser PDF
      // viewer does not work under a sandbox CSP, and PDFs cannot run page script in it.
      ...(rec.file.mimeType === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox" }),
    });
    res.send(bytes);
  }));

  // ---------- lab trend for one test (aggregation pipeline)
  r.get("/labs-trend", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const key = normaliseTestName(String(req.query.test ?? ""));
    if (!key) throw badRequest("test is required");
    const { Types } = await import("mongoose");
    const rows = await H.LabReport.aggregate([
      { $match: { memberId: new Types.ObjectId(mid(req)) } },
      { $unwind: "$results" },
      { $match: { "results.testKey": key, "results.valueNumeric": { $ne: null } } },
      { $project: { _id: 0, date: { $ifNull: ["$reportDate", "$createdAt"] }, value: "$results.valueNumeric", unit: "$results.unit", flag: "$results.flag", refLow: "$results.refLow", refHigh: "$results.refHigh" } },
      { $sort: { date: 1 } }, { $limit: 200 },
    ]);
    res.json({ points: rows });
  }));

  // ---------- expense summary (aggregation)
  r.get("/expenses-summary", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const year = Number(req.query.year) || new Date().getUTCFullYear();
    if (year < 2000 || year > 2100) throw badRequest("Invalid year");
    const { Types } = await import("mongoose");
    const base = { memberId: new Types.ObjectId(mid(req)), spentOn: { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) } };
    const [byMonth, byCategory] = await Promise.all([
      H.HealthExpense.aggregate([{ $match: base }, { $group: { _id: { $month: "$spentOn" }, total: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      H.HealthExpense.aggregate([{ $match: base }, { $group: { _id: "$category", total: { $sum: "$amount" }, count: { $sum: 1 } } }, { $sort: { total: -1 } }]),
    ]);
    res.json({
      year,
      total: byMonth.reduce((s, m) => s + m.total, 0),
      byMonth: byMonth.map((m) => ({ month: m._id, total: m.total, count: m.count })),
      byCategory: byCategory.map((c) => ({ category: c._id, total: c.total, count: c.count })),
    });
  }));

  // ---------- chronological timeline across all history types
  r.get("/timeline", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const f = { memberId: mid(req) };
    const [records, visits, appts, labs, rx, conds] = await Promise.all([
      H.MedicalRecord.find(f).select("title recordType recordDate").sort({ recordDate: -1 }).limit(60).lean(),
      H.DoctorVisit.find(f).select("doctorName reason visitDate").sort({ visitDate: -1 }).limit(60).lean(),
      H.Appointment.find({ ...f, status: { $in: ["completed", "scheduled"] } }).select("doctorName reason scheduledAt status").sort({ scheduledAt: -1 }).limit(60).lean(),
      H.LabReport.find(f).select("labName reportDate createdAt").sort({ reportDate: -1 }).limit(60).lean(),
      H.Prescription.find(f).select("doctorName issuedDate createdAt").sort({ issuedDate: -1 }).limit(60).lean(),
      H.MedicalCondition.find(f).select("name kind diagnosedDate createdAt").sort({ createdAt: -1 }).limit(60).lean(),
    ]);
    const ev = [
      ...records.map((x) => ({ type: "record", id: String(x._id), title: x.title, sub: x.recordType, at: x.recordDate })),
      ...visits.map((x) => ({ type: "visit", id: String(x._id), title: `Visit: ${x.doctorName}`, sub: x.reason, at: x.visitDate })),
      ...appts.map((x) => ({ type: "appointment", id: String(x._id), title: `Appointment: ${x.doctorName}`, sub: x.status, at: x.scheduledAt })),
      ...labs.map((x) => ({ type: "lab", id: String(x._id), title: `Lab report${x.labName ? `: ${x.labName}` : ""}`, sub: null, at: x.reportDate ?? x.createdAt })),
      ...rx.map((x) => ({ type: "prescription", id: String(x._id), title: `Prescription${x.doctorName ? `: ${x.doctorName}` : ""}`, sub: null, at: x.issuedDate ?? x.createdAt })),
      ...conds.map((x) => ({ type: "condition", id: String(x._id), title: x.name, sub: x.kind, at: x.diagnosedDate ?? x.createdAt })),
    ].sort((a, b) => +new Date(b.at as Date) - +new Date(a.at as Date)).slice(0, 100);
    res.json({ events: ev });
  }));
  return r;
}
