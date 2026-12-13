import "dotenv/config";
/**
 * Try MediBox with NO database setup: in-memory MongoDB + in-memory file store. EVERYTHING IS LOST on exit.
 * For real use set MONGODB_URI / CLOUDINARY_* in .env and run `pnpm dev`.
 * Prescription scanning works here only if PRESCRIPTION_SERVICE_URL/TOKEN point at a running engine.
 */
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { loadConfig } from "../src/config";
import { createApp } from "../src/app";
import { ensureSuperAdmin } from "../src/services/seed";
import { engineConfigured } from "../src/services/engine";
import { memoryStorage } from "../src/services/storage-memory";

const mongod = await MongoMemoryServer.create();
const config = loadConfig({
  ...process.env,
  NODE_ENV: "development",
  PORT: process.env.PORT ?? "4000",
  MONGODB_URI: mongod.getUri(),
  JWT_ACCESS_SECRET: randomBytes(32).toString("hex"),
  CORS_ORIGINS: "http://localhost:3000",
  WEB_URL: process.env.WEB_URL ?? "http://localhost:3000",
  // Files go to the in-memory store below, so Cloudinary is not needed; the placeholders only mark "storage available".
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME ?? "dev-memory",
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY ?? "dev-memory",
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET ?? "dev-memory",
} as NodeJS.ProcessEnv);
await mongoose.connect(config.MONGODB_URI);
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

const log = { error: (o: object, m: string) => console.error(m, o), info: (o: object | string, m?: string) => console.log(m ?? o) };
console.log("super admin seed:", await ensureSuperAdmin(config, { info: (m) => console.log(m), error: log.error }));
const app = createApp({
  config, log, storage: memoryStorage(),
  mailer: { sendPasswordReset: async (email, token) => console.log(`[dev] password reset for ${email}: ${config.WEB_URL}/reset-password?token=${token}`) },
});
if (engineConfigured(config)) { app.scanWorker.start(5_000); app.scanWorker.kick(); } else console.log("Prescription engine not configured: scanning disabled");
app.listen(config.PORT, () => console.log(`MediBox API (IN-MEMORY DB + FILES, data is temporary) on http://localhost:${config.PORT}`));
process.on("SIGINT", async () => { await mongoose.disconnect(); await mongod.stop(); process.exit(0); });
