import { ScanJob } from "../models/platform";
import { userHasAiConsent } from "./consent";
import { getSetting } from "./settings";
import type { AnalyzeOptions, Engine } from "./engine";
import { EngineError } from "./engine";
import type { Storage } from "./storage";

const MAX_ATTEMPTS = 3;
const STALE_MS = 5 * 60_000;
type Log = { error: (o: object, m: string) => void; info: (o: object | string, m?: string) => void };

/**
 * Durable background processing: jobs live in MongoDB (status=queued), are claimed atomically, retried with
 * exponential back-off, and survive restarts. Errors are logged (sanitised) on the job and in the app log.
 */
export function createScanWorker({ storage, engine, log }: { storage: Storage; engine: Engine; log: Log }) {
  async function claim() {
    await ScanJob.updateMany({ status: "processing", lockedAt: { $lt: new Date(Date.now() - STALE_MS) } }, { $set: { status: "queued" } }); // crashed worker
    return ScanJob.findOneAndUpdate(
      { status: "queued", nextAttemptAt: { $lte: new Date() } },
      { $set: { status: "processing", lockedAt: new Date() }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, new: true },
    );
  }

  /**
   * Gemini is used only when ALL hold: super-admin enabled it, mode isn't "native", the uploader's consent is active now and was
   * active at upload, and today's Gemini budget isn't spent. Anything else silently means native-only (never a failure).
   */
  async function optionsFor(job: { createdBy?: unknown; aiConsent?: boolean | null }): Promise<AnalyzeOptions> {
    const [enabled, mode, limit] = await Promise.all([getSetting("gemini_enabled"), getSetting("ocr_mode"), getSetting("gemini_daily_limit")]);
    if (!enabled || mode === "native" || limit <= 0 || !job.aiConsent || !(await userHasAiConsent(String(job.createdBy)))) return { mode: "native", geminiConsent: false };
    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    if ((await ScanJob.countDocuments({ "result.hybrid.gemini_used": true, updatedAt: { $gte: since } })) >= limit) return { mode: "native", geminiConsent: false };
    return { mode, geminiConsent: true };
  }

  /** Processes at most one job; returns false when the queue is empty. */
  async function processOnce(): Promise<boolean> {
    const job = await claim();
    if (!job) return false;
    try {
      if (!job.file?.publicId) throw new EngineError("Job has no file", false);
      const bytes = await storage.get({ publicId: job.file.publicId, resourceType: job.file.resourceType as "image" | "raw" });
      if (!bytes) throw new EngineError("Original file could not be read from storage", job.attempts < MAX_ATTEMPTS);
      const opts = await optionsFor(job);
      const result = await engine.analyze(bytes, job.file.mimeType!, opts);
      job.set({ status: "needs_review", result, ocrMode: opts.mode, engineVersion: result.engine_version, lockedAt: undefined });
      await job.save();
      log.info({ scan: String(job._id), medicines: result.medicines.length }, "scan analysed");
    } catch (e) {
      const retryable = e instanceof EngineError ? e.retryable : true;
      const message = (e instanceof Error ? e.message : "Unknown error").slice(0, 500);
      const final = !retryable || job.attempts >= MAX_ATTEMPTS;
      job.errorLog.push({ at: new Date(), message });
      job.set({ status: final ? "failed" : "queued", nextAttemptAt: new Date(Date.now() + 2 ** job.attempts * 15_000), lockedAt: undefined });
      await job.save();
      log.error({ scan: String(job._id), attempt: job.attempts, final, message }, "scan analysis failed");
    }
    return true;
  }

  let running = false;
  const drain = async () => {
    if (running) return;
    running = true;
    try { while (await processOnce()) { /* keep going */ } } finally { running = false; }
  };
  let timer: NodeJS.Timeout | undefined;
  return {
    processOnce,
    /** Start processing now (non-blocking). */
    kick: () => { void drain().catch((e) => log.error({ e }, "scan worker crashed")); },
    start: (intervalMs = 20_000) => { timer = setInterval(() => void drain().catch(() => undefined), intervalMs); timer.unref(); },
    stop: () => timer && clearInterval(timer),
  };
}
export type ScanWorker = ReturnType<typeof createScanWorker>;
