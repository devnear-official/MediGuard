import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { AuthService } from "../services/auth";
import { handler, requireAuth, validateBody, type AuthedRequest } from "../middleware";
import { User } from "../models/user";
import { notFound } from "../lib/errors";
import { AI_CONSENT_VERSION, hasActiveAiConsent, setAiConsent } from "../services/consent";
import { audit } from "../services/access";

const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .refine((p) => /[a-zA-Z]/.test(p) && /\d/.test(p), "Use letters and numbers");
const email = z.string().trim().toLowerCase().email().max(254);

const registerBody = z.object({
  email,
  password,
  fullName: z.string().trim().max(100).optional(),
  preferredLanguage: z.enum(["bn", "en"]).optional(),
});
const loginBody = z.object({ email, password: z.string().min(1).max(128) });
const refreshBody = z.object({ refreshToken: z.string().min(10).max(200) });
const forgotBody = z.object({ email });
const resetBody = z.object({ token: z.string().min(10).max(200), password });
const changeBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
const profileBody = z
  .object({
    fullName: z.string().trim().max(100),
    phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/).nullable(),
    preferredLanguage: z.enum(["bn", "en"]),
    timezone: z.string().max(64),
    onboardingCompleted: z.boolean(),
  })
  .partial()
  .strict(); // roles/status/email can never be set through this endpoint

export const publicUser = (u: any) => ({
  id: String(u._id),
  email: u.email,
  fullName: u.fullName,
  phone: u.phone ?? null,
  preferredLanguage: u.preferredLanguage,
  timezone: u.timezone,
  onboardingCompleted: u.onboardingCompleted,
  roles: u.roles ?? [],
  mustChangePassword: !!u.mustChangePassword,
  createdAt: u.createdAt,
  aiProcessingConsent: hasActiveAiConsent(u.consents),
});

export function authRoutes(auth: AuthService, opts: { limitless?: boolean } = {}) {
  const r = Router();
  // Brute-force protection on credential endpoints (per IP).
  const strict = opts.limitless
    ? (_q: any, _s: any, n: any) => n()
    : rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
  const ua = (req: any) => req.headers["user-agent"] as string | undefined;

  r.post("/register", strict, validateBody(registerBody), handler(async (req, res) => {
    const { user, tokens } = await auth.register(req.body, ua(req));
    res.status(201).json({ user: publicUser(user), ...tokens });
  }));
  r.post("/login", strict, validateBody(loginBody), handler(async (req, res) => {
    const { user, tokens } = await auth.login(req.body.email, req.body.password, ua(req));
    res.json({ user: publicUser(user), ...tokens });
  }));
  r.post("/refresh", strict, validateBody(refreshBody), handler(async (req, res) => {
    res.json(await auth.refresh(req.body.refreshToken, ua(req)));
  }));
  r.post("/logout", validateBody(refreshBody), handler(async (req, res) => {
    await auth.logout(req.body.refreshToken);
    res.status(204).end();
  }));
  r.post("/forgot-password", strict, validateBody(forgotBody), handler(async (req, res) => {
    await auth.forgotPassword(req.body.email);
    res.json({ ok: true }); // identical response whether or not the email exists
  }));
  r.post("/reset-password", strict, validateBody(resetBody), handler(async (req, res) => {
    await auth.resetPassword(req.body.token, req.body.password);
    res.json({ ok: true });
  }));

  const guard = requireAuth(auth);
  r.post("/change-password", guard, validateBody(changeBody), handler(async (req, res) => {
    await auth.changePassword((req as AuthedRequest).userId, req.body.currentPassword, req.body.newPassword);
    res.json({ ok: true });
  }));
  r.get("/me", guard, handler(async (req, res) => {
    const u = await User.findById((req as AuthedRequest).userId).lean();
    if (!u) throw notFound();
    res.json({ user: publicUser(u) });
  }));
  r.patch("/me", guard, validateBody(profileBody), handler(async (req, res) => {
    const u = await User.findByIdAndUpdate((req as AuthedRequest).userId, { $set: req.body }, { new: true, runValidators: true }).lean();
    if (!u) throw notFound();
    res.json({ user: publicUser(u) });
  }));
  /** Consent to send prescription images to the third-party AI service (Claude or Gemini). Off until the user explicitly grants it; revocable. */
  r.get("/consents/ai-processing", guard, handler(async (req, res) => {
    const u = await User.findById((req as AuthedRequest).userId).select("consents").lean();
    res.json({ granted: hasActiveAiConsent(u?.consents as any), version: AI_CONSENT_VERSION });
  }));
  r.put("/consents/ai-processing", guard, validateBody(z.object({ granted: z.boolean(), version: z.literal(AI_CONSENT_VERSION) }).strict()), handler(async (req, res) => {
    const id = (req as AuthedRequest).userId;
    await setAiConsent(id, req.body.granted);
    await audit(id, req.body.granted ? "consent.ai_processing.grant" : "consent.ai_processing.revoke", "user", id);
    res.json({ granted: req.body.granted, version: AI_CONSENT_VERSION });
  }));
  return r;
}
