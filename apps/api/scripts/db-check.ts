import "dotenv/config";
/**
 * Proves MongoDB is connected AND that data really lands in it:
 * registers a throw-away user through the real HTTP API, reads that user back straight from the database, then deletes it.
 *   pnpm db:check            uses MONGODB_URI from .env
 *   pnpm db:check --memory   uses a temporary in-memory MongoDB (sanity check of the code, not of your database)
 */
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import request from "supertest";
import { loadConfig } from "../src/config";
import { createApp } from "../src/app";
import { User } from "../src/models/user";
import { FamilyMember } from "../src/models/family";

let stop = async () => {};
let uri = process.env.MONGODB_URI;
if (process.argv.includes("--memory")) {
  const { MongoMemoryServer } = await import("mongodb-memory-server");
  const m = await MongoMemoryServer.create();
  uri = m.getUri();
  stop = () => m.stop().then(() => undefined);
}
if (!uri) { console.error("FAIL: MONGODB_URI is not set in apps/api/.env"); process.exit(1); }

const config = loadConfig({ ...process.env, MONGODB_URI: uri, JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? randomBytes(32).toString("hex"), NODE_ENV: "test" } as NodeJS.ProcessEnv);
const email = `dbcheck-${Date.now()}@example.com`;
let ok = false;
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  console.log(`1/4 connected to database "${mongoose.connection.name}" on ${mongoose.connection.host}`);
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  const app = createApp({ config, log: { error: () => {}, info: () => {} }, mailer: { sendPasswordReset: async () => {} } });
  const res = await request(app).post("/api/v1/auth/register").send({ email, password: "a", fullName: "DB Check" });
  if (res.status !== 201) throw new Error(`register returned ${res.status}: ${JSON.stringify(res.body)}`);
  console.log("2/4 registered a test user through the API (password \"a\" accepted)");
  const saved = await User.findOne({ email }).select("+passwordHash").lean();
  if (!saved) throw new Error("user NOT found in MongoDB after register");
  const members = await FamilyMember.countDocuments({ ownerId: saved._id }).catch(() => -1);
  console.log(`3/4 read it back from MongoDB: _id=${saved._id}, passwordHash stored=${!!saved.passwordHash}, family profiles=${members}`);
  await FamilyMember.deleteMany({ ownerId: saved._id }).catch(() => undefined);
  await User.deleteOne({ _id: saved._id });
  console.log("4/4 cleaned up the test user");
  ok = true;
} catch (e) {
  console.error("FAIL:", e instanceof Error ? e.message : e);
} finally {
  await mongoose.disconnect().catch(() => undefined);
  await stop();
}
console.log(ok ? "\nPASS: data is being saved to MongoDB." : "\nFAILED: see the error above.");
process.exit(ok ? 0 : 1);
