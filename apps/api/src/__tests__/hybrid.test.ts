import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app";
import { loadConfig } from "../config";
import type { AnalyzeOptions, Engine, EngineResultT } from "../services/engine";
import { AI_CONSENT_VERSION } from "../services/consent";
import { createScanWorker } from "../services/scan-worker";
import { memoryStorage } from "../services/storage-memory";
import { ensureSuperAdmin } from "../services/seed";
import { ScanJob } from "../models/platform";
import { resetSettingsCache } from "../services/settings";

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
const storage = memoryStorage();
const seen: (AnalyzeOptions | undefined)[] = [];
let geminiUsed = false;
const engine: Engine = {
  analyze: async (_b, _m, opts) => {
    seen.push(opts);
    return {
      schema_version: "1", engine_version: "test-1", requires_review: true, ocr: { backends: ["fake"], mean_confidence: 0.9 }, fields: {}, medicines: [], tests: [], warnings: [], page_count: 1, raw_text: "Rx",
      hybrid: { mode: opts?.mode ?? "native", gemini_requested: opts?.mode !== "native", gemini_used: geminiUsed, skipped_reason: null, fusion_status: geminiUsed ? "agreed" : "native_only", summary: {}, fields: [], gemini_only_medicines: [] },
    } as EngineResultT;
  },
};
const log = { error() {}, info() {} };
const SUPER = { email: "root@example.com", password: "Super-secret-12345" };
const config = loadConfig({
  NODE_ENV: "test", MONGODB_URI: "x", JWT_ACCESS_SECRET: "s".repeat(48), PRESCRIPTION_SERVICE_URL: "http://engine.test", PRESCRIPTION_SERVICE_TOKEN: "t".repeat(32),
  CLOUDINARY_CLOUD_NAME: "x", CLOUDINARY_API_KEY: "x", CLOUDINARY_API_SECRET: "x", SUPERADMIN_EMAIL: SUPER.email, SUPERADMIN_PASSWORD: SUPER.password,
} as any);
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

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
  seen.length = 0;
  resetSettingsCache();
  geminiUsed = false;
});

/** upload() also kicks the background worker, so wait until no job is queued/processing instead of racing it. */
async function settled() {
  for (let i = 0; i < 200; i++) {
    await app.scanWorker.processOnce();
    if (!(await ScanJob.exists({ status: { $in: ["queued", "processing"] } }))) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("scan worker did not settle");
}

async function setup() {
  await ensureSuperAdmin(config, log);
  const sa = (await request(app).post("/api/v1/auth/login").send(SUPER)).body.accessToken as string;
  const r = await request(app).post("/api/v1/auth/register").send({ email: "patient@example.com", password: "regular-pass-99" });
  const t = r.body.accessToken as string;
  const self = (await request(app).get("/api/v1/family-members").set(auth(t))).body.members[0].id as string;
  const setSettings = (b: object) => request(app).put("/api/v1/admin/settings").set(auth(sa)).send(b);
  const consent = (granted: boolean) => request(app).put("/api/v1/auth/consents/ai-processing").set(auth(t)).send({ granted, version: AI_CONSENT_VERSION });
  const scan = async () => {
    const up = await request(app).put(`/api/v1/members/${self}/scans`).set(auth(t)).set("Content-Type", "application/octet-stream").send(png);
    expect(up.status).toBe(202);
    await settled();
    return up.body.scan.id as string;
  };
  return { sa, t, setSettings, consent, scan };
}

describe("Gemini gating (privacy + admin policy)", () => {
  it("defaults to native-only: Gemini is off, consent is off", async () => {
    const { scan, t } = await setup();
    await scan();
    expect(seen).toEqual([{ mode: "native", geminiConsent: false }]);
    expect((await request(app).get("/api/v1/auth/me").set(auth(t))).body.user.aiProcessingConsent).toBe(false);
  });

  it("admin enabling Gemini is NOT enough: without the user's consent nothing is sent", async () => {
    const { scan, setSettings } = await setup();
    expect((await setSettings({ gemini_enabled: true, ocr_mode: "full" })).status).toBe(200);
    await scan();
    expect(seen[0]).toEqual({ mode: "native", geminiConsent: false });
  });

  it("consent alone is not enough either: the super admin switch must be on", async () => {
    const { scan, consent } = await setup();
    await consent(true);
    await scan();
    expect(seen[0]).toEqual({ mode: "native", geminiConsent: false });
  });

  it("enabled + mode + consent -> engine is asked for the hybrid mode", async () => {
    const { scan, consent, setSettings } = await setup();
    await setSettings({ gemini_enabled: true, ocr_mode: "smart" });
    expect((await consent(true)).body.granted).toBe(true);
    const id = await scan();
    expect(seen[0]).toEqual({ mode: "smart", geminiConsent: true });
    expect((await ScanJob.findById(id).lean())!.ocrMode).toBe("smart");
  });

  it("revoking consent before processing falls back to native; consent for an old disclosure version is rejected", async () => {
    const { t, consent, setSettings } = await setup();
    await setSettings({ gemini_enabled: true, ocr_mode: "full" });
    await consent(true);
    const self = (await request(app).get("/api/v1/family-members").set(auth(t))).body.members[0].id as string;
    const file = await storage.put(png, "image/png", "scans/test");
    const me = (await request(app).get("/api/v1/auth/me").set(auth(t))).body.user.id as string;
    await ScanJob.create({ memberId: self, createdBy: me, file, status: "queued", aiConsent: true }); // consent was active at upload time...
    await consent(false);                                                                          // ...but is revoked before analysis
    await settled();
    expect(seen[0]).toEqual({ mode: "native", geminiConsent: false });
    expect((await request(app).put("/api/v1/auth/consents/ai-processing").set(auth(t)).send({ granted: true, version: "old" })).status).toBe(400);
  });

  it("daily Gemini limit downgrades to native and 0 disables it", async () => {
    const { scan, consent, setSettings } = await setup();
    await setSettings({ gemini_enabled: true, ocr_mode: "full", gemini_daily_limit: 1 });
    await consent(true);
    geminiUsed = true;
    await scan();
    await scan();
    expect(seen.map((s) => s?.mode)).toEqual(["full", "native"]);
    await setSettings({ gemini_daily_limit: 0 });
    await scan();
    expect(seen[2]).toEqual({ mode: "native", geminiConsent: false });
  });
});

describe("settings authority and validation", () => {
  it("rejects invalid values and unknown keys; regular users and plain admins cannot change them", async () => {
    const { sa, t, setSettings } = await setup();
    expect((await setSettings({ ocr_mode: "turbo" })).status).toBe(400);
    expect((await setSettings({ gemini_daily_limit: -5 })).status).toBe(400);
    expect((await setSettings({ gemini_api_key: "x" })).status).toBe(400); // secrets can never be stored here
    expect((await request(app).put("/api/v1/admin/settings").set(auth(t)).send({ ocr_mode: "full" })).status).toBe(403);
    const mk = await request(app).post("/api/v1/admin/admins").set(auth(sa)).send({ email: "a@example.com", fullName: "A", temporaryPassword: "Temp-password-123", assignments: [] });
    expect(mk.status).toBe(201);
    const at = (await request(app).post("/api/v1/auth/login").send({ email: "a@example.com", password: "Temp-password-123" })).body.accessToken as string;
    expect((await request(app).put("/api/v1/admin/settings").set(auth(at)).send({ gemini_enabled: true })).status).toBe(403);
    const s = (await request(app).get("/api/v1/admin/settings").set(auth(sa))).body.settings;
    expect(s).toMatchObject({ gemini_enabled: false, ocr_mode: "native" });
    expect(JSON.stringify(s)).not.toMatch(/key|secret/i);
  });
});
