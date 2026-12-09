import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import bcrypt from "bcryptjs";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createApp } from "../app";
import { loadConfig } from "../config";
import { ensureSuperAdmin } from "../services/seed";
import { memoryStorage } from "../services/storage-memory";
import { User } from "../models/user";

let mongod: MongoMemoryServer;
let app: ReturnType<typeof createApp>;
const SUPER = { email: "root@example.com", password: "Super-secret-12345" };
const config = loadConfig({ NODE_ENV: "test", MONGODB_URI: "x", JWT_ACCESS_SECRET: "z".repeat(48), SUPERADMIN_EMAIL: SUPER.email, SUPERADMIN_PASSWORD: SUPER.password } as any);
const log = { error() {}, info() {} };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const login = async (email: string, password: string) => (await request(app).post("/api/v1/auth/login").send({ email, password })).body.accessToken as string;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri(), { autoIndex: true });
  app = createApp({ config, log, storage: memoryStorage(), mailer: { sendPasswordReset: async () => {} } });
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterAll(async () => { await mongoose.disconnect(); await mongod.stop(); });
beforeEach(async () => { await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))); });

describe("super admin seed", () => {
  it("creates once, hashes the password, never recreates or overwrites", async () => {
    expect(await ensureSuperAdmin(config, log)).toBe("created");
    const u = await User.findOne({ email: SUPER.email }).select("+passwordHash").lean();
    expect(u!.roles).toEqual(["super_admin"]);
    expect(u!.passwordHash).not.toContain(SUPER.password);
    expect(await bcrypt.compare(SUPER.password, u!.passwordHash)).toBe(true);
    expect(await ensureSuperAdmin(config, log)).toBe("already-seeded");
    // password changed by the owner later must survive restarts
    await User.updateOne({ email: SUPER.email }, { passwordHash: await bcrypt.hash("Changed-by-owner-99", 4) });
    await ensureSuperAdmin(config, log);
    const after = await User.findOne({ email: SUPER.email }).select("+passwordHash").lean();
    expect(await bcrypt.compare("Changed-by-owner-99", after!.passwordHash)).toBe(true);
    // even if the account is later deleted, it is NOT silently recreated
    await User.deleteOne({ email: SUPER.email });
    expect(await ensureSuperAdmin(config, log)).toBe("already-seeded");
    expect(await User.countDocuments({})).toBe(0);
  });
  it("refuses to touch an existing regular account with the same email", async () => {
    await User.create({ email: SUPER.email, passwordHash: await bcrypt.hash("Regular-user-pass1", 4), fullName: "Regular" });
    expect(await ensureSuperAdmin(config, log)).toBe("conflict");
    const u = await User.findOne({ email: SUPER.email }).lean();
    expect(u!.roles).toEqual([]);
  });
  it("skips when env is absent or password is weak", async () => {
    expect(await ensureSuperAdmin({ ...config, SUPERADMIN_EMAIL: undefined }, log)).toBe("skipped");
    expect(await ensureSuperAdmin({ ...config, SUPERADMIN_PASSWORD: "aaaaaaaaaaaaaaaa" }, log)).toBe("skipped");
  });
});

async function world() {
  await ensureSuperAdmin(config, log);
  const sa = await login(SUPER.email, SUPER.password);
  const mkOrg = async (name: string, type = "hospital", extra: object = {}) =>
    (await request(app).post("/api/v1/admin/organizations").set(auth(sa)).send({ name, type, district: "Dhaka", ...extra })).body.item.id as string;
  const orgA = await mkOrg("City Hospital", "hospital", { openingHours: "24h", hoursVerified: true, location: { lat: 23.78, lng: 90.4 } });
  const orgB = await mkOrg("Green Pharmacy", "pharmacy", { location: { lat: 24.9, lng: 91.87 } });
  const mkAdmin = async (email: string, assignments: object[]) => {
    const c = await request(app).post("/api/v1/admin/admins").set(auth(sa)).send({ email, fullName: "Admin " + email, temporaryPassword: "Temp-password-123", assignments });
    expect(c.status).toBe(201);
    return c.body.admin.id as string;
  };
  return { sa, orgA, orgB, mkAdmin, mkOrg };
}

describe("roles and organization-level permissions", () => {
  it("only the super admin can create/manage admins and organizations", async () => {
    const { sa, orgA, mkAdmin } = await world();
    await mkAdmin("a1@example.com", [{ orgId: orgA, permissions: ["view", "edit"] }]);
    const t = await login("a1@example.com", "Temp-password-123");
    // temporary password: nothing works until it is changed
    const blocked = await request(app).get("/api/v1/admin/organizations").set(auth(t));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("password_change_required");
    await request(app).post("/api/v1/auth/change-password").set(auth(t)).send({ currentPassword: "Temp-password-123", newPassword: "My-new-password-77" }).expect(200);
    const t2 = await login("a1@example.com", "My-new-password-77");
    expect((await request(app).get("/api/v1/admin/organizations").set(auth(t2))).status).toBe(200);
    // admin cannot do super-admin things
    expect((await request(app).post("/api/v1/admin/organizations").set(auth(t2)).send({ name: "X", type: "clinic" })).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/admins").set(auth(t2))).status).toBe(403);
    expect((await request(app).post("/api/v1/admin/admins").set(auth(t2)).send({ email: "evil@example.com", fullName: "E", temporaryPassword: "Temp-password-123" })).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/stats").set(auth(t2))).status).toBe(403);
    expect((await request(app).get("/api/v1/admin/audit").set(auth(t2))).status).toBe(403);
    expect((await request(app).put("/api/v1/admin/settings").set(auth(t2)).send({ registration_open: false })).status).toBe(403);
    // super admin can
    expect((await request(app).get("/api/v1/admin/stats").set(auth(sa))).status).toBe(200);
    // anonymous and regular users get nothing
    expect((await request(app).get("/api/v1/admin/organizations")).status).toBe(401);
    const reg = await request(app).post("/api/v1/auth/register").send({ email: "u@example.com", password: "regular-pass-99" });
    expect((await request(app).get("/api/v1/admin/organizations").set(auth(reg.body.accessToken))).status).toBe(403);
  });

  it("admins see and change ONLY their assigned organizations, within granted permissions", async () => {
    const { sa, orgA, orgB, mkAdmin } = await world();
    await mkAdmin("edit@example.com", [{ orgId: orgA, permissions: ["view", "edit"] }]);
    await mkAdmin("view@example.com", [{ orgId: orgB, permissions: ["view"] }]);
    const prep = async (e: string) => {
      const t0 = await login(e, "Temp-password-123");
      await request(app).post("/api/v1/auth/change-password").set(auth(t0)).send({ currentPassword: "Temp-password-123", newPassword: "My-new-password-77" });
      return login(e, "My-new-password-77");
    };
    const ed = await prep("edit@example.com");
    const vw = await prep("view@example.com");

    const list = await request(app).get("/api/v1/admin/organizations").set(auth(ed));
    expect(list.body.items.map((o: any) => o.name)).toEqual(["City Hospital"]);
    expect((await request(app).get(`/api/v1/admin/organizations/${orgB}`).set(auth(ed))).status).toBe(404); // other org: not even visible
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgB}`).set(auth(ed)).send({ phone: "123" })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/admin/organizations/${orgA}`).set(auth(ed))).status).toBe(403);

    const upd = await request(app).patch(`/api/v1/admin/organizations/${orgA}`).set(auth(ed)).send({ phone: "+8801700000000", openingHours: "9-5" });
    expect(upd.status).toBe(200);
    expect(upd.body.item.hoursVerified).toBe(false); // changed hours lose "verified"
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgA}`).set(auth(ed)).send({ status: "suspended" })).status).toBe(403);
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgA}`).set(auth(ed)).send({ hoursVerified: true })).status).toBe(403);
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgA}`).set(auth(ed)).send({ type: "pharmacy" })).status).toBe(403);

    // view-only admin
    expect((await request(app).get(`/api/v1/admin/organizations/${orgB}`).set(auth(vw))).status).toBe(200);
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgB}`).set(auth(vw)).send({ phone: "1" })).status).toBe(403);
    expect((await request(app).get(`/api/v1/admin/organizations/${orgA}`).set(auth(vw))).status).toBe(404);

    // super admin sees all and can re-verify
    expect((await request(app).get("/api/v1/admin/organizations").set(auth(sa))).body.total).toBe(2);
    expect((await request(app).patch(`/api/v1/admin/organizations/${orgA}`).set(auth(sa)).send({ hoursVerified: true })).body.item.hoursVerified).toBe(true);
  });

  it("super admin manages admins: assign, suspend (revokes sessions), delete; cannot touch super admins", async () => {
    const { sa, orgA, orgB, mkAdmin } = await world();
    const id = await mkAdmin("m@example.com", [{ orgId: orgA, permissions: ["view"] }]);
    const put = await request(app).put(`/api/v1/admin/admins/${id}/assignments`).set(auth(sa)).send({ assignments: [{ orgId: orgB, permissions: ["view", "edit"] }] });
    expect(put.body.admin.assignments).toHaveLength(1);
    expect(put.body.admin.assignments[0].name).toBe("Green Pharmacy");
    expect((await request(app).put(`/api/v1/admin/admins/${id}/assignments`).set(auth(sa)).send({ assignments: [{ orgId: new mongoose.Types.ObjectId().toString(), permissions: ["view"] }] })).status).toBe(400);
    const t = await login("m@example.com", "Temp-password-123");
    await request(app).patch(`/api/v1/admin/admins/${id}`).set(auth(sa)).send({ status: "suspended" }).expect(200);
    expect((await request(app).get("/api/v1/auth/me").set(auth(t))).status).toBe(401); // session revoked
    expect((await request(app).post("/api/v1/auth/login").send({ email: "m@example.com", password: "Temp-password-123" })).status).toBe(401);
    const superId = String((await User.findOne({ email: SUPER.email }).lean())!._id);
    expect((await request(app).patch(`/api/v1/admin/admins/${superId}`).set(auth(sa)).send({ status: "suspended" })).status).toBe(404);
    expect((await request(app).delete(`/api/v1/admin/admins/${superId}`).set(auth(sa))).status).toBe(404);
    expect((await request(app).delete(`/api/v1/admin/admins/${id}`).set(auth(sa))).status).toBe(204);
    expect(await User.countDocuments({ roles: "admin" })).toBe(0);
    // weak temporary password rejected
    expect((await request(app).post("/api/v1/admin/admins").set(auth(sa)).send({ email: "w@example.com", fullName: "W", temporaryPassword: "short" })).status).toBe(400);
  });

  it("settings, stats, audit log and user management (no medical data exposed)", async () => {
    const { sa } = await world();
    const reg = await request(app).post("/api/v1/auth/register").send({ email: "cust@example.com", password: "regular-pass-99", fullName: "Cust" });
    await request(app).put("/api/v1/admin/settings").set(auth(sa)).send({ registration_open: false }).expect(200);
    expect((await request(app).put("/api/v1/admin/settings").set(auth(sa)).send({ nonsense: true })).status).toBe(400);
    const closed = await request(app).post("/api/v1/auth/register").send({ email: "late@example.com", password: "regular-pass-99" });
    expect(closed.status).toBe(403);
    expect(closed.body.error.code).toBe("registration_closed");
    await request(app).put("/api/v1/admin/settings").set(auth(sa)).send({ registration_open: true }).expect(200);

    const users = await request(app).get("/api/v1/admin/users").set(auth(sa));
    expect(users.body.items.map((u: any) => u.email)).toEqual(["cust@example.com"]);
    expect(JSON.stringify(users.body)).not.toMatch(/passwordHash|medical/i);
    const uid = reg.body.user.id;
    await request(app).patch(`/api/v1/admin/users/${uid}/status`).set(auth(sa)).send({ status: "suspended" }).expect(200);
    expect((await request(app).get("/api/v1/auth/me").set(auth(reg.body.accessToken))).status).toBe(401);

    const stats = await request(app).get("/api/v1/admin/stats").set(auth(sa));
    expect(stats.body).toMatchObject({ users: 1, admins: 0, familyMembers: 1 });
    const al = await request(app).get("/api/v1/admin/audit").set(auth(sa));
    expect(al.body.items.some((i: any) => i.action === "settings.update" && i.actor === SUPER.email)).toBe(true);
  });
});

describe("public directory", () => {
  it("shows only active organizations, hides unverified hours, supports nearby search", async () => {
    const { sa, orgA, orgB, mkOrg } = await world();
    await request(app).patch(`/api/v1/admin/organizations/${orgB}`).set(auth(sa)).send({ openingHours: "10-8" });
    const hidden = await mkOrg("Hidden Clinic", "clinic");
    await request(app).patch(`/api/v1/admin/organizations/${hidden}`).set(auth(sa)).send({ status: "suspended" });
    const all = await request(app).get("/api/v1/public/organizations");
    expect(all.body.items.map((o: any) => o.name).sort()).toEqual(["City Hospital", "Green Pharmacy"]);
    expect(all.body.items.find((o: any) => o.id === orgA).openingHours).toBe("24h"); // verified
    expect(all.body.items.find((o: any) => o.id === orgB).openingHours).toBeNull(); // not verified
    expect((await request(app).get(`/api/v1/public/organizations/${hidden}`)).status).toBe(404);
    expect((await request(app).get("/api/v1/public/organizations?type=pharmacy")).body.items).toHaveLength(1);
    const near = await request(app).get("/api/v1/public/organizations?lat=23.78&lng=90.41&radiusKm=10");
    expect(near.body.items.map((o: any) => o.name)).toEqual(["City Hospital"]);
    expect((await request(app).get("/api/v1/public/organizations?lat=abc&lng=1")).status).toBe(400);
  });
});
