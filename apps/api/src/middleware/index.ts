import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { HttpError, badRequest, unauthorized } from "../lib/errors";
import { User } from "../models/user";
import type { AuthService } from "../services/auth";

export interface AuthedRequest extends Request {
  userId: string;
}

export const requireAuth = (auth: AuthService) => async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const h = req.headers.authorization;
    if (!h?.startsWith("Bearer ")) throw unauthorized();
    const { sub, tv } = auth.verifyAccess(h.slice(7));
    const user = await User.findById(sub).select("status tokenVersion mustChangePassword").lean();
    // tokenVersion check lets password reset / change revoke all outstanding access tokens.
    if (!user || user.status !== "active" || user.tokenVersion !== tv) throw unauthorized("Invalid or expired session");
    // Accounts created with a temporary password can do nothing except change it.
    if (user.mustChangePassword && !/^\/api\/v1\/auth\/(change-password|me|logout)(\?|$)/.test(req.originalUrl)) {
      throw new HttpError(403, "password_change_required", "You must change your temporary password first");
    }
    (req as AuthedRequest).userId = sub;
    next();
  } catch (e) {
    next(e);
  }
};

export const requireRole = (...roles: string[]) => async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const u = await User.findById((req as AuthedRequest).userId).select("roles").lean();
    if (!u?.roles?.some((r) => roles.includes(r))) throw new HttpError(403, "forbidden", "Staff access required");
    next();
  } catch (e) {
    next(e);
  }
};

/** Validates and replaces req.body with the parsed (stripped, typed) value. */
export function validateBody<S extends ZodTypeAny>(schema: S) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const r = schema.safeParse(req.body);
    if (!r.success) return next(badRequest("Validation failed", r.error.flatten().fieldErrors));
    req.body = r.data as z.infer<S>;
    next();
  };
}

/** Express 5 forwards rejected promises, but keep an explicit wrapper for clarity/consistency. */
export const handler =
  (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    fn(req, res).catch(next);

export function errorHandler(log: { error: (o: object, m: string) => void }) {
  return (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err instanceof ZodError) {
      return res.status(400).json({ error: { code: "bad_request", message: "Validation failed", details: err.flatten().fieldErrors } });
    }
    const e = err as { name?: string; code?: number; type?: string };
    if (e?.name === "ValidationError" || e?.name === "CastError") {
      return res.status(400).json({ error: { code: "bad_request", message: "Invalid input" } });
    }
    if (e?.code === 11000) return res.status(409).json({ error: { code: "conflict", message: "Already exists" } });
    if (e?.type === "entity.parse.failed") return res.status(400).json({ error: { code: "bad_request", message: "Malformed JSON" } });
    // Unknown error: log server-side, never leak internals to the client.
    log.error({ err }, "unhandled error");
    res.status(500).json({ error: { code: "internal", message: "Something went wrong" } });
  };
}
