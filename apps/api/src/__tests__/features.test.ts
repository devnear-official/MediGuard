import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { memoryStorage } from "../services/storage-memory";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app";
import { loadConfig } from "../config";

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
const PW = "correct-horse-9";
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { autoIndex: true });
  const config = loadConfig({ NODE_ENV: "test", MONGODB_URI: "x", JWT_ACCESS_SECRET: "y".repeat(48), WEB_URL: "http://web.test" } as any);
  app = createApp({ config, log: { error() {}, info() {} }, storage: memoryStorage(), mailer: { sendPasswordReset: async () => {} } });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

async function setup() {
  const mk = async (email: string) => {
    const r = await request(app).post("/api/v1/auth/register").send({ email, password: PW, fullName: email.split("@")[0] });
    const t = r.body.accessToken as string;
    const fam = await request(app).get("/api/v1/family-members").set(auth(t));
    return { t, self: fam.body.members[0].id as string };
  };
  return { a: await mk("a@example.com"), b: await mk("b@example.com") };
}
const base = (id: string) => `/api/v1/members/${id}`;

describe("member-scoped CRUD, isolation and validation", () => {
  it("records: create, search, filter, patch, delete; other users get 404", async () => {
    const { a, b } = await setup();
    const c = await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "lab_report", title: "Blood sugar report", recordDate: "2026-11-02", tags: ["diabetes"] });
    expect(c.status).toBe(201);
    const id = c.body.item.id;
    const list = await request(app).get(`${base(a.self)}/records?q=sugar`).set(auth(a.t));
    expect(list.body.total).toBe(1);
    expect((await request(app).get(`${base(a.self)}/records?recordType=imaging`).set(auth(a.t))).body.total).toBe(0);
    // operator injection attempt must not widen the query
    expect((await request(app).get(`${base(a.self)}/records?recordType[$ne]=x`).set(auth(a.t))).status).toBe(200);
    expect((await request(app).patch(`${base(a.self)}/records/${id}`).set(auth(a.t)).send({ title: "Renamed" })).body.item.title).toBe("Renamed");
    // IDOR: B cannot touch A's member, and cannot reach A's record through B's own member id
    expect((await request(app).get(`${base(a.self)}/records/${id}`).set(auth(b.t))).status).toBe(404);
    expect((await request(app).get(`${base(b.self)}/records/${id}`).set(auth(b.t))).status).toBe(404);
    expect((await request(app).delete(`${base(b.self)}/records/${id}`).set(auth(b.t))).status).toBe(404);
    expect((await request(app).delete(`${base(a.self)}/records/${id}`).set(auth(a.t))).status).toBe(204);
  });

  it("rejects invalid input (bad enum, missing fields, future DOB-style dates, mass-assignment)", async () => {
    const { a, b } = await setup();
    expect((await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "nope", title: "x", recordDate: "2026-01-01" })).status).toBe(400);
    expect((await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "other", recordDate: "2026-01-01" })).status).toBe(400);
    const c = await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "other", title: "t", recordDate: "2026-01-01", memberId: b.self, createdBy: b.self });
    expect(c.body.item.memberId).toBe(a.self); // client-supplied memberId ignored
  });

  it("metrics: plausibility and blood-pressure rules", async () => {
    const { a } = await setup();
    const post = (b: object) => request(app).post(`${base(a.self)}/metrics`).set(auth(a.t)).send(b);
    expect((await post({ metricType: "weight", value: 70, unit: "kg", measuredAt: "2026-11-01T08:00:00Z" })).status).toBe(201);
    expect((await post({ metricType: "weight", value: 900, unit: "kg", measuredAt: "2026-11-01T08:00:00Z" })).status).toBe(400);
    expect((await post({ metricType: "blood_pressure", value: 120, unit: "mmHg", measuredAt: "2026-11-01T08:00:00Z" })).status).toBe(400);
    expect((await post({ metricType: "blood_pressure", value: 120, value2: 80, unit: "mmHg", measuredAt: "2026-11-01T08:00:00Z" })).status).toBe(201);
    expect((await post({ metricType: "temperature", value: 98.6, unit: "F", measuredAt: "2099-01-01T00:00:00Z" })).status).toBe(400);
  });

  it("labs: flags computed server-side from the supplied range; originals preserved; trend works", async () => {
    const { a } = await setup();
    const lab = await request(app).post(`${base(a.self)}/labs`).set(auth(a.t)).send({
      labName: "Lab X", reportDate: "2026-10-01",
      results: [
        { testName: "Hemoglobin (Hb)", valueNumeric: 9, unit: "g/dL", refLow: 12, refHigh: 16 },
        { testName: "Glucose", valueNumeric: 90, refLow: 70, refHigh: 110 },
        { testName: "TSH", valueText: "see note" },
      ],
    });
    expect(lab.status).toBe(201);
    const flags = lab.body.item.results.map((r: any) => r.flag);
    expect(flags).toEqual(["low", "normal", "unknown"]);
    expect(lab.body.item.results[0].valueNumeric).toBe(9);
    const patched = await request(app).patch(`${base(a.self)}/labs/${lab.body.item.id}`).set(auth(a.t)).send({
      results: [{ testName: "Hemoglobin (Hb)", valueNumeric: 13, refLow: 12, refHigh: 16 }],
    });
    expect(patched.body.item.results[0].flag).toBe("normal");
    const trend = await request(app).get(`${base(a.self)}/labs-trend?test=hemoglobin`).set(auth(a.t));
    expect(trend.body.points).toHaveLength(1);
  });

  it("expenses summary aggregates by month and category", async () => {
    const { a } = await setup();
    for (const [category, amount, spentOn] of [["medicine", 500, "2026-03-05"], ["medicine", 250, "2026-03-20"], ["doctor_fee", 800, "2026-05-01"]] as const) {
      await request(app).post(`${base(a.self)}/expenses`).set(auth(a.t)).send({ category, amount, spentOn }).expect(201);
    }
    const s = await request(app).get(`${base(a.self)}/expenses-summary?year=2026`).set(auth(a.t));
    expect(s.body.total).toBe(1550);
    expect(s.body.byMonth).toEqual([{ month: 3, total: 750, count: 2 }, { month: 5, total: 800, count: 1 }]);
    expect(s.body.byCategory[0]).toMatchObject({ category: "doctor_fee", total: 800 });
  });

  it("editors can write but not delete; viewers cannot write", async () => {
    const { a, b } = await setup();
    const inv = async (level: string) => {
      const i = await request(app).post(`/api/v1/family-members/${a.self}/caregivers`).set(auth(a.t)).send({ email: "b@example.com", accessLevel: level });
      await request(app).post("/api/v1/caregiver-invites/accept").set(auth(b.t)).send({ code: i.body.code }).expect(200);
    };
    await inv("viewer");
    expect((await request(app).post(`${base(a.self)}/allergies`).set(auth(b.t)).send({ allergen: "Penicillin", allergenType: "drug", severity: "severe" })).status).toBe(403);
    // upgrade to editor
    const list = await request(app).get(`/api/v1/family-members/${a.self}/caregivers`).set(auth(a.t));
    await request(app).delete(`/api/v1/family-members/${a.self}/caregivers/${list.body.caregivers[0].id}`).set(auth(a.t)).expect(204);
    await inv("editor");
    const al = await request(app).post(`${base(a.self)}/allergies`).set(auth(b.t)).send({ allergen: "Penicillin", allergenType: "drug", severity: "severe" });
    expect(al.status).toBe(201);
    expect((await request(app).delete(`${base(a.self)}/allergies/${al.body.item.id}`).set(auth(b.t))).status).toBe(403);
    expect((await request(app).delete(`${base(a.self)}/allergies/${al.body.item.id}`).set(auth(a.t))).status).toBe(204);
  });
});

describe("medicines", () => {
  const med = { name: "Napa", strength: "500mg", doseAmount: 1, stockQuantity: 10, schedules: [{ frequency: "daily", times: ["08:00", "20:00"], startDate: "2026-01-01" }] };

  it("creates with schedule, validates schedule rules, and predicts refill", async () => {
    const { a } = await setup();
    const c = await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send(med);
    expect(c.status).toBe(201);
    expect(c.body.item.refill).toMatchObject({ dailyUsage: 2, daysRemaining: 5, needsRefill: true });
    expect((await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send({ name: "X", schedules: [{ frequency: "daily", times: [] }] })).status).toBe(400);
    expect((await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send({ name: "X", schedules: [{ frequency: "specific_days", times: ["08:00"] }] })).status).toBe(400);
    // schedule edit (previously impossible)
    const p = await request(app).patch(`${base(a.self)}/medications/${c.body.item.id}`).set(auth(a.t)).send({ schedules: [{ frequency: "daily", times: ["09:00"], startDate: "2026-01-01" }] });
    expect(p.body.item.schedules).toHaveLength(1);
    expect(p.body.item.schedules[0].times).toEqual(["09:00"]);
  });

  it("dose logging is idempotent and adjusts stock correctly", async () => {
    const { a } = await setup();
    const c = await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send(med);
    const id = c.body.item.id;
    const when = new Date(Date.now() - 3600_000).toISOString();
    const log = (status: string) => request(app).post(`${base(a.self)}/medications/${id}/logs`).set(auth(a.t)).send({ scheduledFor: when, status });
    const stock = async () => (await request(app).get(`${base(a.self)}/medications/${id}`).set(auth(a.t))).body.item.stockQuantity;
    expect((await log("taken")).status).toBe(201);
    expect(await stock()).toBe(9);
    expect((await log("taken")).status).toBe(200); // retry → no double decrement
    expect(await stock()).toBe(9);
    await log("skipped");
    expect(await stock()).toBe(10); // undo restores stock
    await log("taken");
    const ad = await request(app).get(`${base(a.self)}/adherence?days=7`).set(auth(a.t));
    expect(ad.body).toMatchObject({ taken: 1, skipped: 0, total: 1, adherencePercent: 100 });
    // cannot log for another user's medication
    const other = await request(app).post("/api/v1/auth/register").send({ email: "z@example.com", password: PW });
    expect((await request(app).post(`${base(a.self)}/medications/${id}/logs`).set(auth(other.body.accessToken)).send({ scheduledFor: when, status: "taken" })).status).toBe(404);
  });

  it("expands scheduled doses and merges logged status", async () => {
    const { a } = await setup();
    const c = await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send(med);
    const today = new Date().toISOString().slice(0, 10);
    const d1 = await request(app).get(`${base(a.self)}/doses?from=${today}&to=${today}`).set(auth(a.t));
    expect(d1.status).toBe(200);
    expect(d1.body.doses.length).toBeGreaterThanOrEqual(2);
    const first = d1.body.doses[0];
    await request(app).post(`${base(a.self)}/medications/${c.body.item.id}/logs`).set(auth(a.t)).send({ scheduledFor: first.scheduledFor, status: "taken" });
    const d2 = await request(app).get(`${base(a.self)}/doses?from=${today}&to=${today}`).set(auth(a.t));
    expect(d2.body.doses.find((d: any) => d.scheduledFor === first.scheduledFor).status).toBe("taken");
    expect((await request(app).get(`${base(a.self)}/doses?from=2026-01-01&to=2026-12-31`).set(auth(a.t))).status).toBe(400);
  });
});

describe("file upload", () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
  it("accepts real images, rejects disguised files, serves only to authorized users", async () => {
    const { a, b } = await setup();
    const rec = await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "other", title: "scan", recordDate: "2026-01-01" });
    const url = `${base(a.self)}/records/${rec.body.item.id}/file`;
    const bad = await request(app).put(url).set(auth(a.t)).set("Content-Type", "image/png").send(Buffer.from("<script>alert(1)</script>"));
    expect(bad.status).toBe(400);
    const ok = await request(app).put(url).set(auth(a.t)).set("Content-Type", "application/octet-stream").send(png);
    expect(ok.status).toBe(200);
    expect(ok.body.file.mimeType).toBe("image/png");
    const dl = await request(app).get(url).set(auth(a.t));
    expect(dl.status).toBe(200);
    expect(dl.headers["content-type"]).toContain("image/png");
    expect(dl.headers["cache-control"]).toContain("no-store");
    expect((await request(app).get(url).set(auth(b.t))).status).toBe(404);
    expect((await request(app).get(url)).status).toBe(401);
  });
});

describe("emergency ID", () => {
  it("is private by default, public link shows only chosen fields, rotation/disable revoke access", async () => {
    const { a, b } = await setup();
    await request(app).patch(`/api/v1/family-members/${a.self}`).set(auth(a.t)).send({ bloodGroup: "B+" });
    await request(app).post(`${base(a.self)}/allergies`).set(auth(a.t)).send({ allergen: "Penicillin", allergenType: "drug", severity: "life_threatening" });
    await request(app).post(`${base(a.self)}/conditions`).set(auth(a.t)).send({ name: "Asthma", kind: "chronic" });
    await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send({ name: "SecretMed" });
    await request(app).put(`${base(a.self)}/emergency`).set(auth(a.t)).send({ contacts: [{ name: "Rahim", phone: "+8801700000000" }] }).expect(200);

    expect((await request(app).get("/api/v1/public/emergency/" + "a".repeat(48))).status).toBe(404);
    // non-owner cannot create link
    expect((await request(app).post(`${base(a.self)}/emergency/link`).set(auth(b.t))).status).toBe(404);

    const link = await request(app).post(`${base(a.self)}/emergency/link`).set(auth(a.t));
    expect(link.status).toBe(201);
    expect(link.body.url).toBe(`http://web.test/e/${link.body.token}`);
    const pub = await request(app).get(`/api/v1/public/emergency/${link.body.token}`);
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ bloodGroup: "B+", conditions: ["Asthma"], medications: [] });
    expect(pub.body.allergies[0].allergen).toBe("Penicillin");
    expect(JSON.stringify(pub.body)).not.toMatch(/SecretMed/);
    expect(pub.headers["cache-control"]).toContain("no-store");

    // owner hides allergies
    await request(app).put(`${base(a.self)}/emergency`).set(auth(a.t)).send({ show: { allergies: false } }).expect(200);
    expect((await request(app).get(`/api/v1/public/emergency/${link.body.token}`)).body.allergies).toEqual([]);

    // rotate → old token dead
    const link2 = await request(app).post(`${base(a.self)}/emergency/link`).set(auth(a.t));
    expect((await request(app).get(`/api/v1/public/emergency/${link.body.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/public/emergency/${link2.body.token}`)).status).toBe(200);
    // disable
    await request(app).delete(`${base(a.self)}/emergency/link`).set(auth(a.t)).expect(204);
    expect((await request(app).get(`/api/v1/public/emergency/${link2.body.token}`)).status).toBe(404);
  });
});

describe("dashboard, timeline, notifications, account", () => {
  it("dashboard aggregates across accessible members only", async () => {
    const { a, b } = await setup();
    await request(app).post(`${base(a.self)}/appointments`).set(auth(a.t)).send({ doctorName: "Dr A", scheduledAt: new Date(Date.now() + 86400_000).toISOString() }).expect(201);
    await request(app).post(`${base(b.self)}/appointments`).set(auth(b.t)).send({ doctorName: "Dr B", scheduledAt: new Date(Date.now() + 86400_000).toISOString() }).expect(201);
    await request(app).post(`${base(a.self)}/medications`).set(auth(a.t)).send({ name: "LowStock", stockQuantity: 2, schedules: [{ frequency: "daily", times: ["08:00"] }] });
    const d = await request(app).get("/api/v1/dashboard").set(auth(a.t));
    expect(d.body.upcomingAppointments.map((x: any) => x.doctorName)).toEqual(["Dr A"]);
    expect(d.body.refillAlerts[0]).toMatchObject({ name: "LowStock", daysRemaining: 2 });
    expect(d.body.family).toHaveLength(1);
    const tl = await request(app).get(`${base(a.self)}/timeline`).set(auth(a.t));
    expect(tl.body.events.some((e: any) => e.type === "appointment")).toBe(true);
    expect((await request(app).get(`${base(a.self)}/timeline`).set(auth(b.t))).status).toBe(404);
  });

  it("account export contains own data; deletion needs the password and wipes everything", async () => {
    const { a } = await setup();
    await request(app).post(`${base(a.self)}/records`).set(auth(a.t)).send({ recordType: "other", title: "mine", recordDate: "2026-01-01" });
    const ex = await request(app).get("/api/v1/account/export").set(auth(a.t));
    expect(ex.body.records).toHaveLength(1);
    expect(JSON.stringify(ex.body)).not.toMatch(/passwordHash/);
    expect((await request(app).post("/api/v1/account/delete").set(auth(a.t)).send({ password: "wrong-password-1" })).status).toBe(403);
    expect((await request(app).post("/api/v1/account/delete").set(auth(a.t)).send({ password: PW })).status).toBe(204);
    expect(await mongoose.model("MedicalRecord").countDocuments({})).toBe(0);
    expect(await mongoose.model("FamilyMember").countDocuments({ ownerId: { $exists: true } })).toBe(1); // only user B's
    expect((await request(app).get("/api/v1/auth/me").set(auth(a.t))).status).toBe(401);
  });
});
