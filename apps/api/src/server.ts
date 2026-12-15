import "dotenv/config";
import mongoose from "mongoose";
import pino from "pino";
import { loadConfig } from "./config";
import { createApp } from "./app";
import type { Mailer } from "./services/auth";
import { ensureSuperAdmin } from "./services/seed";
import { engineConfigured } from "./services/engine";
import { storageConfigured } from "./services/storage";

const config = loadConfig();
const log = pino({ level: config.NODE_ENV === "production" ? "info" : "debug", redact: ["req.headers.authorization"] });

// No SMTP provider configured yet: say so clearly instead of pretending an email was sent.
// In development the token is logged so the flow can be exercised; it is NEVER logged in production.
const mailer: Mailer = {
  async sendPasswordReset(email, token) {
    if (config.SMTP_URL) throw new Error("SMTP transport not implemented yet");
    if (config.NODE_ENV !== "production") log.warn({ email, resetUrl: `${config.WEB_URL}/reset-password?token=${token}` }, "dev only: password reset link");
    else log.error("Password reset requested but no email provider is configured (SMTP_URL)");
  },
};

try {
  await mongoose.connect(config.MONGODB_URI, { autoIndex: config.NODE_ENV !== "production", serverSelectionTimeoutMS: 10_000 });
  log.info({ db: mongoose.connection.name, host: mongoose.connection.host }, "MongoDB connected");
} catch (e) {
  log.error({ err: e instanceof Error ? e.message : e }, "MongoDB connection failed: check MONGODB_URI in apps/api/.env (Atlas: allow your IP under Network Access)");
  process.exit(1);
}
await Promise.all(Object.values(mongoose.models).map((m) => m.init().catch((e) => log.error({ e }, "index init failed"))));

// One-time, idempotent: never recreates or overwrites the account on later starts.
const seeded = await ensureSuperAdmin(config, { info: (m) => log.info(m), error: (o, m) => log.error(o, m) });
log.info(`super admin seed: ${seeded}`);

if (!storageConfigured(config)) log.warn("Cloudinary is not configured: file uploads are disabled (503) until CLOUDINARY_* are set");
if (!engineConfigured(config)) log.warn("Prescription engine is not configured: prescription scanning is disabled (503)");
else log.info({ model: config.GEMINI_MODEL }, "Prescription scanning enabled via direct Gemini API");

const app = createApp({ config, mailer, log });
if (config.PRESCRIPTION_WORKER === "on" && engineConfigured(config)) {
  app.scanWorker.start();
  app.scanWorker.kick(); // pick up anything queued before the last shutdown
}
const server = app.listen(config.PORT, () => log.info(`MediBox API listening on :${config.PORT}`));

const shutdown = async () => {
  app.scanWorker.stop();
  server.close();
  await mongoose.disconnect();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
