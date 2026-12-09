import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app";
import { loadConfig } from "../config";
import { EngineError, type Engine, type EngineResultT } from "../services/engine";
import { createScanWorker } from "../services/scan-worker";
import { proposeSchedule } from "../services/schedule";
import { memoryStorage } from "../services/storage-memory";
import { ensureSuperAdmin } from "../services/seed";

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
const storage = memoryStorage();
let engineImpl: Engine["analyze"];
const engine: Engine = { analyze: (b, m) => engineImpl(b, m) };
const log = { error() {}, info() {} };
const config = loadConfig({
  NODE_ENV: "test", MONGODB_URI: "x", JWT_ACCESS_SECRET: "s".repeat(48), PRESCRIPTION_SERVICE_URL: "http://engine.test", PRESCRIPTION_SERVICE_TOKEN: "t".repeat(32),
  CLOUDINARY_CLOUD_NAME: "x", CLOUDINARY_API_KEY: "x", CLOUDINARY_API_SECRET: "x", SUPERADMIN_EMAIL: "root@example.com", SUPERADMIN_PASSWORD: "Super-secret-12345",
} as any);
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

const f = (value: string | null, confidence = 0.95, flags: string[] = []) => ({ value, confidence, flags });
const med = (name: string, pattern: string | null, extra: Partial<Record<string, any>> = {}) => ({
  raw_text: `Tab. ${name} ${pattern ?? ""}`, name: f(name, 0.9), generic_suggestion: null, strength: f("500mg"), dose_form: f("tablet"), route: f(null, 0, ["missing"]),
  dose: f("1"), dose_pattern: f(pattern), frequency: f(null, 0, ["missing"]), timing: f("after_meal"), duration: f("7"), refill: f(null, 0, ["missing"]), instructions: f(null, 0),
  flags: [], needs_review: false, ...extra,
});
const result = (medicines: any[]): EngineResultT => ({
  schema_version: "1", engine_version: "test-1", requires_review: true, ocr: { backends: ["fake"], mean_confidence: 0.9 },
  fields: { doctor_name: f("Dr. Rahman"), prescription_date: f("2026-11-01") }, medicines, tests: [f("CBC")], warnings: [], page_count: 1, raw_text: "Rx",
} as EngineResultT);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { autoIndex: true });
  const worker = createScanWorker({ storage, engine, log });
  app = createApp({ config, log, storage, engine, worker, mailer: { sendPasswordReset: async () => {} } });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  engineImpl = async () => result([med("Napa", "1+0+1")]);
});

async function user(email: string) {
  const r = await request(app).post("/api/v1/auth/register").send({ email, password: "regular-pass-99" });
  const t = r.body.accessToken as string;
  const self = (await request(app).get("/api/v1/family-members").set(auth(t))).body.members[0].id as string;
  return { t, self };
}
const upload = (t: string, m: string, body: Buffer = png) => request(app).put(`/api/v1/members/${m}/scans`).set(auth(t)).set("Content-Type", "application/octet-stream").send(body);
const settle = async () => { while (await app.scanWorker.processOnce()) { /* drain */ } };
const confirmBody = (extra: object = {}) => ({ doctorName: "Dr. Rahman", issuedDate: "2026-11-01", tests: ["CBC"], items: [{ medicineName: "Napa", strength: "500mg", dosePattern: "1+0+1", durationDays: 7, timing: "after_meal", verified: true }], ...extra });

describe("prescription scan lifecycle", () => {
  it("uploads the original, processes in the background, and waits for review", async () => {
    const a = await user("a@example.com");
    const up = await upload(a.t, a.self);
    expect(up.status).toBe(202);
    expect(up.body.scan.status).toBe("queued");
    expect(storage.size()).toBe(1);
    await settle();
    const s = await request(app).get(`/api/v1/members/${a.self}/scans/${up.body.scan.id}`).set(auth(a.t));
    expect(s.body.scan.status).toBe("needs_review");
    expect(s.body.scan.result.medicines[0].name.value).toBe("Napa");
    // original is retrievable only with access
    expect((await request(app).get(`/api/v1/members/${a.self}/scans/${up.body.scan.id}/file`).set(auth(a.t))).body.length).toBe(png.length);
    const b = await user("b@example.com");
    expect((await request(app).get(`/api/v1/members/${a.self}/scans/${up.body.scan.id}`).set(auth(b.t))).status).toBe(404);
    expect((await request(app).get(`/api/v1/members/${a.self}/scans/${up.body.scan.id}/file`).set(auth(b.t))).status).toBe(404);
  });

  it("never creates medicines or schedules before the user confirms — and not even after, until they choose", async () => {
    const a = await user("a@example.com");
    const up = await upload(a.t, a.self);
    await settle();
    const base = `/api/v1/members/${a.self}/scans/${up.body.scan.id}`;
    // nothing created by analysis
    expect(await mongoose.model("Medication").countDocuments({})).toBe(0);
    expect(await mongoose.model("Prescription").countDocuments({})).toBe(0);
    // schedule proposals are refused while unconfirmed
    expect((await request(app).get(`${base}/schedule-preview`).set(auth(a.t))).status).toBe(409);
    // confirm requires every medicine to be explicitly verified
    expect((await request(app).post(`${base}/confirm`).set(auth(a.t)).send(confirmBody({ items: [{ medicineName: "Napa", verified: false }] }))).status).toBe(400);
    expect((await request(app).post(`${base}/confirm`).set(auth(a.t)).send(confirmBody({ items: [{ medicineName: "", verified: true }] }))).status).toBe(400);
    expect((await request(app).post(`${base}/confirm`).set(auth(a.t)).send({ items: [], tests: [] })).status).toBe(400);
    expect(await mongoose.model("Prescription").countDocuments({})).toBe(0);

    const ok = await request(app).post(`${base}/confirm`).set(auth(a.t)).send(confirmBody());
    expect(ok.status).toBe(200);
    expect(ok.body.prescription.extractionStatus).toBe("confirmed");
    expect(ok.body.prescription.items[0]).toMatchObject({ medicineName: "Napa", userVerified: true });
    expect(await mongoose.model("MedicalRecord").countDocuments({ recordType: "prescription" })).toBe(1);
    expect(await mongoose.model("Medication").countDocuments({})).toBe(0); // still no schedule
    expect((await request(app).post(`${base}/confirm`).set(auth(a.t)).send(confirmBody())).status).toBe(409); // not twice

    const pv = await request(app).get(`${base}/schedule-preview`).set(auth(a.t));
    expect(pv.status).toBe(200);
    expect(pv.body.proposals[0].proposal).toMatchObject({ manual: false, frequency: "daily", times: ["08:00", "21:00"], doseAmount: 1, durationDays: 7 });
    expect(await mongoose.model("Medication").countDocuments({})).toBe(0); // proposals are not saved
    // the saved record keeps the original file and the raw engine output for audit
    const rx = await mongoose.model("Prescription").findOne({}).lean() as any;
    expect(rx.extractionRaw.engine_version).toBe("test-1");
    const rec = await mongoose.model("MedicalRecord").findOne({}).lean() as any;
    expect(rec.file.publicId).toBeTruthy();
  });

  it("retries transient engine failures with back-off, then fails cleanly; non-retryable fails at once; retry works", async () => {
    const a = await user("a@example.com");
    let calls = 0;
    engineImpl = async () => { calls++; throw new EngineError("engine down", true); };
    const up = await upload(a.t, a.self);
    const id = up.body.scan.id;
    const base = `/api/v1/members/${a.self}/scans/${id}`;
    for (let i = 0; i < 3; i++) {
      await settle();
      await mongoose.model("ScanJob").updateOne({ _id: id, status: "queued" }, { nextAttemptAt: new Date(0) }); // skip the wait
    }
    await settle();
    expect(calls).toBe(3);
    const failed = await request(app).get(base).set(auth(a.t));
    expect(failed.body.scan.status).toBe("failed");
    expect(failed.body.scan.lastError).toMatch(/engine down/);

    engineImpl = async () => result([med("Napa", "1+0+1")]);
    expect((await request(app).post(`${base}/retry`).set(auth(a.t))).status).toBe(200);
    await settle();
    expect((await request(app).get(base).set(auth(a.t))).body.scan.status).toBe("needs_review");

    engineImpl = async () => { throw new EngineError("bad schema", false); };
    const up2 = await upload(a.t, a.self);
    await settle();
    expect((await request(app).get(`/api/v1/members/${a.self}/scans/${up2.body.scan.id}`).set(auth(a.t))).body.scan.status).toBe("failed");
  });

  it("validates uploads, honours the kill-switch, and enforces permissions", async () => {
    const a = await user("a@example.com");
    expect((await upload(a.t, a.self, Buffer.from("<script>alert(1)</script>"))).status).toBe(400);
    expect((await upload(a.t, a.self, Buffer.alloc(0))).status).toBe(400);
    const b = await user("b@example.com");
    expect((await upload(b.t, a.self)).status).toBe(404);
    // viewer caregiver cannot upload; editor can
    const inv = await request(app).post(`/api/v1/family-members/${a.self}/caregivers`).set(auth(a.t)).send({ email: "b@example.com", accessLevel: "viewer" });
    await request(app).post("/api/v1/caregiver-invites/accept").set(auth(b.t)).send({ code: inv.body.code }).expect(200);
    expect((await upload(b.t, a.self)).status).toBe(403);
    // super admin switches scanning off
    await ensureSuperAdmin(config, log);
    const sa = (await request(app).post("/api/v1/auth/login").send({ email: "root@example.com", password: "Super-secret-12345" })).body.accessToken;
    await request(app).put("/api/v1/admin/settings").set(auth(sa)).send({ scan_enabled: false }).expect(200);
    const off = await upload(a.t, a.self);
    expect(off.status).toBe(503);
    expect(off.body.error.code).toBe("scan_disabled");
    await request(app).put("/api/v1/admin/settings").set(auth(sa)).send({ scan_enabled: true }).expect(200);
  });

  it("reports a clear 503 when storage or the engine is not configured", async () => {
    const bare = createApp({ config: loadConfig({ NODE_ENV: "test", MONGODB_URI: "x", JWT_ACCESS_SECRET: "s".repeat(48) } as any), log, mailer: { sendPasswordReset: async () => {} } });
    const r = await request(bare).post("/api/v1/auth/register").send({ email: "n@example.com", password: "regular-pass-99" });
    const t = r.body.accessToken;
    const self = (await request(bare).get("/api/v1/family-members").set(auth(t))).body.members[0].id;
    const up = await request(bare).put(`/api/v1/members/${self}/scans`).set(auth(t)).send(png);
    expect(up.status).toBe(503);
    expect(up.body.error.code).toBe("storage_not_configured");
    const rec = await request(bare).post(`/api/v1/members/${self}/records`).set(auth(t)).send({ recordType: "other", title: "t", recordDate: "2026-01-01" });
    const file = await request(bare).put(`/api/v1/members/${self}/records/${rec.body.item.id}/file`).set(auth(t)).send(png);
    expect(file.status).toBe(503);
  });

  it("draft review is saved without confirming; deleting a scan keeps a file still used by a record", async () => {
    const a = await user("a@example.com");
    const before = storage.size();
    const up = await upload(a.t, a.self);
    await settle();
    const base = `/api/v1/members/${a.self}/scans/${up.body.scan.id}`;
    const d = await request(app).patch(`${base}/review`).set(auth(a.t)).send({ doctorName: "Dr. X", items: [{ medicineName: "Napa", verified: false }] });
    expect(d.status).toBe(200);
    expect(d.body.scan.status).toBe("needs_review");
    expect(d.body.scan.reviewed.doctorName).toBe("Dr. X");
    await request(app).post(`${base}/confirm`).set(auth(a.t)).send(confirmBody()).expect(200);
    expect((await request(app).patch(`${base}/review`).set(auth(a.t)).send({ items: [] })).status).toBe(409);
    await request(app).delete(base).set(auth(a.t)).expect(204);
    expect(storage.size()).toBe(before + 1); // the prescription record still owns the original
  });
});

describe("schedule proposals (from confirmed data only; never guessed)", () => {
  it("derives schedules from patterns/frequency codes and refuses ambiguity", () => {
    expect(proposeSchedule({ medicineName: "x", dosePattern: "1+1+1", durationDays: 5 })).toMatchObject({ manual: false, times: ["08:00", "14:00", "21:00"], doseAmount: 1, durationDays: 5 });
    expect(proposeSchedule({ medicineName: "x", dosePattern: "0+0+1" })).toMatchObject({ manual: false, times: ["21:00"] });
    expect(proposeSchedule({ medicineName: "x", dosePattern: "1+1+1+1" })).toMatchObject({ times: ["08:00", "13:00", "18:00", "22:00"] });
    expect(proposeSchedule({ medicineName: "x", dosePattern: "2+0+1" })).toMatchObject({ manual: true });
    expect(proposeSchedule({ medicineName: "x", dosePattern: "0+0+0" })).toMatchObject({ manual: true });
    expect(proposeSchedule({ medicineName: "x", frequencyText: "BD" })).toMatchObject({ manual: false, times: ["08:00", "20:00"] });
    expect(proposeSchedule({ medicineName: "x", frequencyText: "sos" })).toMatchObject({ manual: false, frequency: "as_needed", times: [] });
    expect(proposeSchedule({ medicineName: "x", frequencyText: "when I remember" })).toMatchObject({ manual: true });
    expect(proposeSchedule({ medicineName: "x" })).toMatchObject({ manual: true });
  });
});
