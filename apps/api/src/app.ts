import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import type { Config } from "./config";
import { createAuthService, type Mailer } from "./services/auth";
import { authRoutes } from "./routes/auth";
import { familyRoutes, inviteRoutes } from "./routes/family";
import { errorHandler, requireAuth } from "./middleware";
import { memberResources } from "./routes/member-resources";
import { medicationRoutes } from "./routes/medications";
import { emergencyRoutes, platformRoutes, publicRoutes } from "./routes/platform";
import { createStorage, type Storage } from "./services/storage";
import { adminRoutes } from "./routes/admin";
import { directoryRoutes } from "./routes/directory";
import { scanRoutes } from "./routes/scans";
import { createScanWorker, type ScanWorker } from "./services/scan-worker";
import { httpEngine, unconfiguredEngine, engineConfigured, type Engine } from "./services/engine";

export interface AppDeps {
  config: Config;
  mailer: Mailer;
  storage?: Storage;
  engine?: Engine;
  worker?: ScanWorker;
  log: { error: (o: object, m: string) => void; info: (o: object | string, m?: string) => void };
}

export function createApp({ config, mailer, log, storage = createStorage(config), engine = engineConfigured(config) ? httpEngine(config) : unconfiguredEngine(), worker = createScanWorker({ storage, engine, log }) }: AppDeps) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet());
  const origins = config.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: origins, credentials: false, maxAge: 600 }));
  app.use(express.json({ limit: "100kb" }));
  if (config.NODE_ENV !== "test") {
    app.use(rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
  }

  const auth = createAuthService(config, mailer);
  app.get("/health", (_req, res) => res.json({ ok: true }));
  const v1 = express.Router();
  v1.use("/auth", authRoutes(auth, { limitless: config.NODE_ENV === "test" }));
  v1.use("/family-members", familyRoutes(auth, storage));
  v1.use("/caregiver-invites", inviteRoutes(auth));
  // Everything member-scoped passes the auth guard once; each handler then checks member access.
  v1.use("/members/:memberId", requireAuth(auth), memberResources(storage), medicationRoutes(), emergencyRoutes(config), scanRoutes({ config, storage, worker }));
  v1.use("/public", publicRoutes({ limitless: config.NODE_ENV === "test" }), directoryRoutes());
  v1.use("/admin", adminRoutes(auth));
  v1.use(platformRoutes(auth, storage));
  app.use("/api/v1", v1);

  app.use((_req, res) => res.status(404).json({ error: { code: "not_found", message: "Not found" } }));
  app.use(errorHandler(log));
  return Object.assign(app, { scanWorker: worker });
}
