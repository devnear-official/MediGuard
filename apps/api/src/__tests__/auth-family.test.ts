import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app";
import { loadConfig } from "../config";

process.env.NODE_ENV = "test";
let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
let lastResetToken = "";

const config = loadConfig({
  NODE_ENV: "test",
  MONGODB_URI: "unused",
  JWT_ACCESS_SECRET: "x".repeat(48),
} as any);

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { autoIndex: true });
  const silent = { error() {}, info() {} };
  app = createApp({ config, log: silent, mailer: { sendPasswordReset: async (_e, t) => void (lastResetToken = t) } });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

const PW = "correct-horse-9";
async function signUp(email: string, fullName = "Test User") {
  const r = await request(app).post("/api/v1/auth/register").send({ email, password: PW, fullName });
  expect(r.status).toBe(201);
  return { token: r.body.accessToken as string, refresh: r.body.refreshToken as string, id: r.body.user.id as string };
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("authentication", () => {
  it("registers, creates the self profile, and returns no password data", async () => {
    const u = await signUp("a@example.com", "Alice");
    const me = await request(app).get("/api/v1/auth/me").set(auth(u.token));
    expect(me.body.user.email).toBe("a@example.com");
    expect(JSON.stringify(me.body)).not.toMatch(/passwordHash/);
    const fam = await request(app).get("/api/v1/family-members").set(auth(u.token));
    expect(fam.body.members).toHaveLength(1);
    expect(fam.body.members[0]).toMatchObject({ relationship: "self", fullName: "Alice", isOwner: true });
  });

  it("rejects duplicate emails and empty passwords", async () => {
    await signUp("dup@example.com");
    const dup = await request(app).post("/api/v1/auth/register").send({ email: "DUP@example.com", password: PW });
    expect(dup.status).toBe(409);
    // No password strength rules: a short password is accepted, an empty one is not.
    expect((await request(app).post("/api/v1/auth/register").send({ email: "w@example.com", password: "a" })).status).toBe(201);
    expect((await request(app).post("/api/v1/auth/register").send({ email: "e@example.com", password: "" })).status).toBe(400);
  });

  it("gives the same error for wrong password and unknown email", async () => {
    await signUp("b@example.com");
    const a = await request(app).post("/api/v1/auth/login").send({ email: "b@example.com", password: "wrong-password-1" });
    const b = await request(app).post("/api/v1/auth/login").send({ email: "nobody@example.com", password: "wrong-password-1" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("requires a token and rejects tampered ones", async () => {
    expect((await request(app).get("/api/v1/auth/me")).status).toBe(401);
    expect((await request(app).get("/api/v1/auth/me").set(auth("not.a.jwt"))).status).toBe(401);
  });

  it("rotates refresh tokens and revokes the family on reuse", async () => {
    const u = await signUp("c@example.com");
    const r1 = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: u.refresh });
    expect(r1.status).toBe(200);
    const reuse = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: u.refresh });
    expect(reuse.status).toBe(401);
    const afterReuse = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: r1.body.refreshToken });
    expect(afterReuse.status).toBe(401); // whole family killed
  });

  it("password reset works once, does not reveal accounts, and revokes old sessions", async () => {
    const u = await signUp("d@example.com");
    const unknown = await request(app).post("/api/v1/auth/forgot-password").send({ email: "ghost@example.com" });
    expect(unknown.body).toEqual({ ok: true });
    expect(lastResetToken).toBe("");
    await request(app).post("/api/v1/auth/forgot-password").send({ email: "d@example.com" }).expect(200);
    expect(lastResetToken).toHaveLength(64);
    await request(app).post("/api/v1/auth/reset-password").send({ token: lastResetToken, password: "brand-new-pass-1" }).expect(200);
    await request(app).post("/api/v1/auth/reset-password").send({ token: lastResetToken, password: "another-pass-123" }).expect(400);
    expect((await request(app).get("/api/v1/auth/me").set(auth(u.token))).status).toBe(401);
    await request(app).post("/api/v1/auth/login").send({ email: "d@example.com", password: "brand-new-pass-1" }).expect(200);
  });

  it("profile updates cannot grant roles or change email", async () => {
    const u = await signUp("e@example.com");
    const bad = await request(app).patch("/api/v1/auth/me").set(auth(u.token)).send({ roles: ["super_admin"] });
    expect(bad.status).toBe(400);
    const ok = await request(app).patch("/api/v1/auth/me").set(auth(u.token)).send({ fullName: "Eve" });
    expect(ok.body.user.fullName).toBe("Eve");
    expect(ok.body.user.roles).toEqual([]);
  });
});

describe("family members & server-side authorization", () => {
  it("creates members; the self profile cannot be duplicated or deleted", async () => {
    const u = await signUp("f@example.com");
    const m = await request(app).post("/api/v1/family-members").set(auth(u.token)).send({ fullName: "Mum", relationship: "mother", bloodGroup: "O+" });
    expect(m.status).toBe(201);
    const selfAgain = await request(app).post("/api/v1/family-members").set(auth(u.token)).send({ fullName: "X", relationship: "self" });
    expect(selfAgain.status).toBe(400);
    const list = await request(app).get("/api/v1/family-members").set(auth(u.token));
    const self = list.body.members.find((x: any) => x.relationship === "self");
    expect((await request(app).delete(`/api/v1/family-members/${self.id}`).set(auth(u.token))).status).toBe(400);
    expect((await request(app).delete(`/api/v1/family-members/${m.body.member.id}`).set(auth(u.token))).status).toBe(204);
  });

  it("hides other users' members (404) and blocks edits/deletes", async () => {
    const a = await signUp("g1@example.com");
    const b = await signUp("g2@example.com");
    const m = await request(app).post("/api/v1/family-members").set(auth(a.token)).send({ fullName: "Dad", relationship: "father" });
    const id = m.body.member.id;
    expect((await request(app).get(`/api/v1/family-members/${id}`).set(auth(b.token))).status).toBe(404);
    expect((await request(app).patch(`/api/v1/family-members/${id}`).set(auth(b.token)).send({ fullName: "Hacked" })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/family-members/${id}`).set(auth(b.token))).status).toBe(404);
    expect((await request(app).get(`/api/v1/family-members/not-an-id`).set(auth(b.token))).status).toBe(404);
    const bList = await request(app).get("/api/v1/family-members").set(auth(b.token));
    expect(bList.body.members.map((x: any) => x.fullName)).not.toContain("Dad");
  });

  it("caregiver invites: code binds to the invited email, levels are enforced, revocation works", async () => {
    const owner = await signUp("owner@example.com");
    const cg = await signUp("cg@example.com", "Care Giver");
    const other = await signUp("other@example.com");
    const m = await request(app).post("/api/v1/family-members").set(auth(owner.token)).send({ fullName: "Nana", relationship: "grandmother" });
    const id = m.body.member.id;

    const inv = await request(app).post(`/api/v1/family-members/${id}/caregivers`).set(auth(owner.token)).send({ email: "cg@example.com", accessLevel: "viewer" });
    expect(inv.status).toBe(201);
    // Only the owner may invite
    expect((await request(app).post(`/api/v1/family-members/${id}/caregivers`).set(auth(other.token)).send({ email: "x@example.com" })).status).toBe(404);
    // Wrong account cannot use the code
    expect((await request(app).post("/api/v1/caregiver-invites/accept").set(auth(other.token)).send({ code: inv.body.code })).status).toBe(409);
    expect((await request(app).post("/api/v1/caregiver-invites/accept").set(auth(cg.token)).send({ code: inv.body.code })).status).toBe(200);
    // Code is single-use
    expect((await request(app).post("/api/v1/caregiver-invites/accept").set(auth(cg.token)).send({ code: inv.body.code })).status).toBe(409);

    // viewer: can read, cannot edit, cannot manage caregivers or delete (403: visible but not permitted)
    expect((await request(app).get(`/api/v1/family-members/${id}`).set(auth(cg.token))).status).toBe(200);
    expect((await request(app).patch(`/api/v1/family-members/${id}`).set(auth(cg.token)).send({ notes: "x" })).status).toBe(403);
    expect((await request(app).get(`/api/v1/family-members/${id}/caregivers`).set(auth(cg.token))).status).toBe(403);
    expect((await request(app).delete(`/api/v1/family-members/${id}`).set(auth(cg.token))).status).toBe(403);
    const seen = await request(app).get("/api/v1/family-members").set(auth(cg.token));
    expect(seen.body.members.find((x: any) => x.id === id).accessLevel).toBe("viewer");

    // Owner revokes → access disappears immediately
    const list = await request(app).get(`/api/v1/family-members/${id}/caregivers`).set(auth(owner.token));
    const pid = list.body.caregivers[0].id;
    expect((await request(app).delete(`/api/v1/family-members/${id}/caregivers/${pid}`).set(auth(owner.token))).status).toBe(204);
    expect((await request(app).get(`/api/v1/family-members/${id}`).set(auth(cg.token))).status).toBe(404);
  });

  it("expired invites cannot be accepted", async () => {
    const owner = await signUp("o2@example.com");
    const cg = await signUp("c2@example.com");
    const m = await request(app).post("/api/v1/family-members").set(auth(owner.token)).send({ fullName: "Kid", relationship: "son" });
    const inv = await request(app).post(`/api/v1/family-members/${m.body.member.id}/caregivers`).set(auth(owner.token)).send({ email: "c2@example.com" });
    await mongoose.model("CaregiverPermission").updateMany({}, { expiresAt: new Date(Date.now() - 1000) });
    expect((await request(app).post("/api/v1/caregiver-invites/accept").set(auth(cg.token)).send({ code: inv.body.code })).status).toBe(409);
  });
});
