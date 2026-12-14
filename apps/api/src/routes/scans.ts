import express, { Router, type Request } from "express";
import { z } from "zod";
import type { Config } from "../config";
import { handler, validateBody, type AuthedRequest } from "../middleware";
import { LEVEL, audit, isObjectId, requireMemberAccess } from "../services/access";
import { userHasAiConsent } from "../services/consent";
import { MedicalRecord, Prescription } from "../models/health";
import { ScanJob } from "../models/platform";
import { engineConfigured } from "../services/engine";
import type { ScanWorker } from "../services/scan-worker";
import { proposeSchedule } from "../services/schedule";
import { getSetting } from "../services/settings";
import { sniffMime, storageConfigured, type Storage } from "../services/storage";
import { badRequest, conflict, HttpError, notFound } from "../lib/errors";
import { out } from "./member-resources";

const uid = (req: Request) => (req as AuthedRequest).userId;
const mid = (req: Request) => String(req.params.memberId);
const t = (n: number) => z.string().trim().max(n);

const item = z.object({
  medicineName: t(200).min(1), strength: t(60).optional(), dosageForm: t(60).optional(), route: t(60).optional(), dose: t(60).optional(),
  dosePattern: z.string().regex(/^[0-9]+(\.[0-9]+)?(\+[0-9]+(\.[0-9]+)?){2,3}$/).optional(), frequencyText: t(100).optional(),
  timing: z.enum(["before_meal", "after_meal", "with_meal", "any"]).optional(), durationDays: z.number().int().min(1).max(3650).optional(),
  instructions: t(500).optional(), refill: t(100).optional(),
});
const common = {
  patientName: t(120).optional(), patientAge: t(20).optional(), patientSex: t(20).optional(), doctorName: t(120).optional(), doctorSpecialty: t(120).optional(), chamber: t(200).optional(),
  issuedDate: z.coerce.date().optional(), diagnosis: t(1000).optional(), advice: t(2000).optional(), followUp: t(500).optional(),
  tests: z.array(t(200).min(1)).max(40).default([]),
};
const draftBody = z.object({ ...common, items: z.array(item.extend({ verified: z.boolean().default(false) })).max(40).default([]) });
// Confirming requires the user to have ticked EVERY medicine as verified. No exceptions.
const confirmBody = z.object({ ...common, items: z.array(item.extend({ verified: z.literal(true, { errorMap: () => ({ message: "Every medicine must be verified by you" }) }) })).max(40).default([]) })
  .refine((b) => b.items.length > 0 || b.tests.length > 0, { message: "Add at least one medicine or test before confirming" });

const view = (j: any, withResult = true) => ({
  id: String(j._id), memberId: String(j.memberId), status: j.status, attempts: j.attempts, createdAt: j.createdAt, updatedAt: j.updatedAt,
  file: j.file ? { mimeType: j.file.mimeType, size: j.file.size } : null, engineVersion: j.engineVersion ?? null, ocrMode: j.ocrMode ?? "native",
  lastError: j.status === "failed" ? j.errorLog?.[j.errorLog.length - 1]?.message ?? "Analysis failed" : null,
  ...(withResult ? { result: j.result ?? null, reviewed: j.reviewed ?? null } : {}),
  confirmedAt: j.confirmedAt ?? null, prescriptionId: j.prescriptionId ? String(j.prescriptionId) : null, medicalRecordId: j.medicalRecordId ? String(j.medicalRecordId) : null,
});

export function scanRoutes({ config, storage, worker }: { config: Config; storage: Storage; worker: ScanWorker }) {
  const r = Router({ mergeParams: true });
  const load = async (req: Request, lean = false) => {
    if (!isObjectId(String(req.params.id))) throw notFound();
    const q = ScanJob.findOne({ _id: req.params.id, memberId: mid(req) });
    const j = lean ? await q.lean() : await q;
    if (!j) throw notFound();
    return j as any;
  };

  r.get("/scans", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const items = await ScanJob.find({ memberId: mid(req) }).sort({ createdAt: -1 }).limit(50).select("-result -reviewed").lean();
    res.json({ items: items.map((j) => view(j, false)) });
  }));

  r.put("/scans", express.raw({ type: () => true, limit: "10mb" }), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    if (!(await getSetting("scan_enabled"))) throw new HttpError(503, "scan_disabled", "Prescription scanning is temporarily turned off.");
    if (!storageConfigured(config)) throw new HttpError(503, "storage_not_configured", "File storage is not configured (Cloudinary).");
    if (!engineConfigured(config)) throw new HttpError(503, "engine_not_configured", "The prescription engine is not configured.");
    const body = req.body as Buffer;
    if (!Buffer.isBuffer(body) || !body.length) throw badRequest("Empty upload");
    const mime = sniffMime(body);
    if (!mime) throw badRequest("Only JPEG, PNG, WebP or PDF files are allowed");
    const file = await storage.put(body, mime, `scans/${mid(req)}`);
    const job = await ScanJob.create({ memberId: mid(req), createdBy: uid(req), file, status: "queued", aiConsent: await userHasAiConsent(uid(req)) });
    await audit(uid(req), "scan.upload", "scan", String(job._id), mid(req));
    worker.kick();
    res.status(202).json({ scan: view(job.toObject(), false) });
  }));

  r.get("/scans/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    res.json({ scan: view(await load(req, true)) });
  }));

  /** The untouched original (access-checked, streamed; never a public URL). */
  r.get("/scans/:id/file", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const j = await load(req, true);
    const bytes = j.file?.publicId ? await storage.get({ publicId: j.file.publicId, resourceType: j.file.resourceType }) : null;
    if (!bytes) throw notFound();
    res.set({
      "Content-Type": j.file.mimeType, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      ...(j.file.mimeType === "application/pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; sandbox" }),
    }).send(bytes);
  }));

  /** Save the user's corrections as a draft. Does not confirm anything. */
  r.patch("/scans/:id/review", validateBody(draftBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    const j = await load(req);
    if (j.status !== "needs_review") throw conflict("This scan is not awaiting review");
    j.set("reviewed", req.body);
    j.markModified("reviewed");
    await j.save();
    res.json({ scan: view(j.toObject()) });
  }));

  /**
   * Confirm: the user's reviewed data becomes a Prescription + MedicalRecord (original file attached).
   * NO medicines/schedules are created here — see schedule-preview, which is only available after this.
   */
  r.post("/scans/:id/confirm", validateBody(confirmBody), handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    if (!isObjectId(String(req.params.id))) throw notFound();
    const j = await ScanJob.findOneAndUpdate({ _id: req.params.id, memberId: mid(req), status: "needs_review" }, { $set: { status: "confirmed", confirmedAt: new Date(), confirmedBy: uid(req) } }, { new: true });
    if (!j) throw conflict("This scan is not awaiting review (it may already be confirmed)");
    const b = req.body as z.infer<typeof confirmBody>;
    try {
      const record = await MedicalRecord.create({
        memberId: mid(req), createdBy: uid(req), recordType: "prescription", title: `Prescription${b.doctorName ? ` – ${b.doctorName}` : ""}`,
        recordDate: b.issuedDate ?? new Date(), providerName: b.doctorName, file: j.file, tags: ["scanned"],
      });
      const rx = await Prescription.create({
        memberId: mid(req), createdBy: uid(req), medicalRecordId: record._id, doctorName: b.doctorName, doctorSpecialty: b.doctorSpecialty, chamber: b.chamber,
        patientName: b.patientName, patientAge: b.patientAge, patientSex: b.patientSex, issuedDate: b.issuedDate, diagnosis: b.diagnosis, advice: b.advice, followUp: b.followUp, tests: b.tests,
        items: b.items.map(({ verified: _x, ...i }) => ({ ...i, userVerified: true })),
        extractionStatus: "confirmed", confirmedAt: new Date(), confirmedBy: uid(req), extractionRaw: j.result, extractionConfidence: (j.result as any)?.ocr?.mean_confidence ?? undefined,
      });
      j.set({ reviewed: b, prescriptionId: rx._id, medicalRecordId: record._id });
      j.markModified("reviewed");
      await j.save();
      await audit(uid(req), "scan.confirm", "scan", String(j._id), mid(req));
      res.json({ scan: view(j.toObject()), prescription: out(rx.toObject()) });
    } catch (e) {
      await ScanJob.updateOne({ _id: j._id }, { $set: { status: "needs_review" }, $unset: { confirmedAt: 1, confirmedBy: 1 } }); // roll back
      throw e;
    }
  }));

  /** Proposed schedules for a CONFIRMED prescription. Proposals only — saving a medicine is a separate, explicit user action. */
  r.get("/scans/:id/schedule-preview", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.viewer);
    const j = await load(req, true);
    if (j.status !== "confirmed" || !j.prescriptionId) throw conflict("Confirm the prescription first. Schedules are only proposed for reviewed and confirmed data.");
    const rx = await Prescription.findById(j.prescriptionId).lean();
    res.json({
      prescriptionId: String(j.prescriptionId),
      proposals: (rx?.items ?? []).map((i: any) => ({ medicineName: i.medicineName, strength: i.strength ?? null, dosageForm: i.dosageForm ?? null, instructions: i.instructions ?? null, proposal: proposeSchedule(i) })),
    });
  }));

  r.post("/scans/:id/reject", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    const j = await load(req);
    if (!["needs_review", "failed"].includes(j.status)) throw conflict("Only scans awaiting review or failed can be rejected");
    j.status = "rejected";
    await j.save();
    res.json({ scan: view(j.toObject(), false) });
  }));

  r.post("/scans/:id/retry", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.editor);
    const j = await load(req);
    if (j.status !== "failed") throw conflict("Only failed scans can be retried");
    j.set({ status: "queued", attempts: 0, nextAttemptAt: new Date() });
    await j.save();
    worker.kick();
    res.json({ scan: view(j.toObject(), false) });
  }));

  r.delete("/scans/:id", handler(async (req, res) => {
    await requireMemberAccess(uid(req), mid(req), LEVEL.manager);
    const j = await load(req);
    if (j.status === "processing") throw conflict("This scan is being analysed right now");
    await ScanJob.deleteOne({ _id: j._id });
    // The asset may also be attached to the saved prescription record; only remove it if nothing else uses it.
    if (j.file?.publicId && !(await MedicalRecord.exists({ "file.publicId": j.file.publicId }))) await storage.remove({ publicId: j.file.publicId, resourceType: j.file.resourceType }).catch(() => undefined);
    await audit(uid(req), "scan.delete", "scan", String(j._id), mid(req));
    res.status(204).end();
  }));
  return r;
}
