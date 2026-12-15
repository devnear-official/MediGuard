/**
 * Vercel serverless entry. `pnpm build` bundles this file into api/index.js (see scripts/build-vercel.mjs).
 * Differences from src/server.ts: no app.listen, the MongoDB connection is cached across warm invocations,
 * and scan analysis runs under waitUntil() because a serverless function has no background timers.
 */
import mongoose from "mongoose";
import pino from "pino";
import { waitUntil } from "@vercel/functions";
import type { IncomingMessage, ServerResponse } from "node:http";
import { loadConfig } from "./config";
import { createApp } from "./app";
import { ensureSuperAdmin } from "./services/seed";
import type { Mailer } from "./services/auth";

const config = loadConfig();
const log = pino({ level: "info", redact: ["req.headers.authorization"] });
const mailer: Mailer = {
  async sendPasswordReset() { log.error("Password reset requested but no email provider is configured (SMTP_URL)"); },
};

const app = createApp({ config, mailer, log });
// No interval worker on serverless: process the queue after the response is sent, within the function's maxDuration.
app.scanWorker.kick = () => waitUntil((async () => { while (await app.scanWorker.processOnce()) { /* drain */ } })().catch((e) => log.error({ e }, "scan worker failed")));

let ready: Promise<void> | undefined;
function connect() {
  ready ??= (async () => {
    mongoose.set("bufferCommands", false);
    await mongoose.connect(config.MONGODB_URI, { autoIndex: false, serverSelectionTimeoutMS: 8000, maxPoolSize: 5 });
    await ensureSuperAdmin(config, { info: (m) => log.info(m), error: (o, m) => log.error(o, m) });
  })().catch((e) => { ready = undefined; throw e; }); // a failed connect is retried on the next request
  return ready;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.url === "/health" || req.url === "/api/health") { res.setHeader("content-type", "application/json"); res.end('{"ok":true}'); return; }
  try {
    await connect();
  } catch (e) {
    log.error({ err: e instanceof Error ? e.message : String(e) }, "database connection failed");
    res.statusCode = 503;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: { code: "db_unavailable", message: "Database unavailable" } }));
    return;
  }
  (app as unknown as (q: IncomingMessage, s: ServerResponse) => void)(req, res);
}
