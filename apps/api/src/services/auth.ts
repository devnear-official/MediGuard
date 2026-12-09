import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { Config } from "../config";
import { User } from "../models/user";
import { AuthToken } from "../models/user";
import { FamilyMember } from "../models/family";
import { EmergencyProfile } from "../models/health";
import { conflict, unauthorized, badRequest, HttpError } from "../lib/errors";
import { hashToken, randomToken } from "../lib/crypto";
import { getSetting } from "./settings";

const ACCESS_TTL_S = 15 * 60;
const REFRESH_TTL_MS = 30 * 24 * 3600 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
const BCRYPT_COST = process.env.NODE_ENV === "test" ? 4 : 12;

export interface Mailer {
  sendPasswordReset(email: string, token: string): Promise<void>;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export function createAuthService(config: Config, mailer: Mailer) {
  const signAccess = (userId: string, tv: number) =>
    jwt.sign({ sub: userId, tv }, config.JWT_ACCESS_SECRET, { expiresIn: ACCESS_TTL_S, algorithm: "HS256" });

  async function issue(userId: string, tv: number, userAgent?: string, family = randomToken(8)): Promise<Tokens> {
    const refreshToken = randomToken(32);
    await AuthToken.create({
      userId,
      kind: "refresh",
      tokenHash: hashToken(refreshToken),
      family,
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      userAgent: userAgent?.slice(0, 200),
    });
    return { accessToken: signAccess(userId, tv), refreshToken, expiresIn: ACCESS_TTL_S };
  }

  return {
    verifyAccess(token: string): { sub: string; tv: number } {
      try {
        const p = jwt.verify(token, config.JWT_ACCESS_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
        return { sub: String(p.sub), tv: Number(p.tv ?? 0) };
      } catch {
        throw unauthorized("Invalid or expired session");
      }
    },

    /** Port of handle_new_user(): account + "self" family member (+ emergency profile, disabled). */
    async register(input: { email: string; password: string; fullName?: string; preferredLanguage?: "bn" | "en" }, ua?: string) {
      if (!(await getSetting("registration_open"))) throw new HttpError(403, "registration_closed", "New registrations are currently closed.");
      const email = input.email.toLowerCase().trim();
      if (await User.exists({ email })) throw conflict("An account with this email already exists");
      const name = (input.fullName?.trim() || email.split("@")[0] || "Me").slice(0, 100);
      const user = await User.create({
        email,
        passwordHash: await bcrypt.hash(input.password, BCRYPT_COST),
        fullName: name,
        preferredLanguage: input.preferredLanguage ?? "bn",
      });
      try {
        const self = await FamilyMember.create({ ownerId: user._id, linkedUserId: user._id, fullName: name, relationship: "self" });
        await EmergencyProfile.create({ memberId: self._id });
      } catch (e) {
        // Standalone MongoDB has no transactions: compensate so we never leave a half-created account.
        await FamilyMember.deleteMany({ ownerId: user._id });
        await User.deleteOne({ _id: user._id });
        throw e;
      }
      return { user, tokens: await issue(String(user._id), user.tokenVersion, ua) };
    },

    async login(emailRaw: string, password: string, ua?: string) {
      const user = await User.findOne({ email: emailRaw.toLowerCase().trim() }).select("+passwordHash");
      // Same error for unknown email / wrong password; always run a hash comparison (timing).
      const ok = await bcrypt.compare(password, user?.passwordHash ?? "$2a$04$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi");
      if (!user || !ok) throw unauthorized("Incorrect email or password");
      if (user.status !== "active") throw unauthorized("This account is not active");
      return { user, tokens: await issue(String(user._id), user.tokenVersion, ua) };
    },

    /** Rotating refresh tokens; presenting an already-used token revokes the whole family. */
    async refresh(refreshToken: string, ua?: string): Promise<Tokens> {
      const row = await AuthToken.findOne({ kind: "refresh", tokenHash: hashToken(refreshToken) });
      if (!row || row.expiresAt < new Date()) throw unauthorized("Invalid or expired session");
      if (row.usedAt) {
        await AuthToken.deleteMany({ kind: "refresh", family: row.family });
        throw unauthorized("Invalid or expired session");
      }
      const user = await User.findById(row.userId);
      if (!user || user.status !== "active") throw unauthorized("Invalid or expired session");
      row.usedAt = new Date();
      await row.save();
      return issue(String(user._id), user.tokenVersion, ua, row.family ?? undefined);
    },

    async logout(refreshToken: string) {
      const row = await AuthToken.findOne({ kind: "refresh", tokenHash: hashToken(refreshToken) });
      if (row) await AuthToken.deleteMany({ kind: "refresh", family: row.family });
    },

    /** Always resolves the same way so the endpoint cannot be used to discover registered emails. */
    async forgotPassword(emailRaw: string) {
      const user = await User.findOne({ email: emailRaw.toLowerCase().trim() });
      if (!user || user.status !== "active") return;
      const token = randomToken(32);
      await AuthToken.deleteMany({ userId: user._id, kind: "password_reset" });
      await AuthToken.create({ userId: user._id, kind: "password_reset", tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
      await mailer.sendPasswordReset(user.email, token);
    },

    async resetPassword(token: string, newPassword: string) {
      const row = await AuthToken.findOne({ kind: "password_reset", tokenHash: hashToken(token) });
      if (!row || row.expiresAt < new Date() || row.usedAt) throw badRequest("This reset link is invalid or has expired");
      const user = await User.findById(row.userId);
      if (!user) throw badRequest("This reset link is invalid or has expired");
      user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
      user.mustChangePassword = false;
      user.tokenVersion += 1; // invalidates all existing access tokens
      await user.save();
      await AuthToken.deleteMany({ userId: user._id }); // all refresh + reset tokens
    },

    async changePassword(userId: string, current: string, next: string) {
      const user = await User.findById(userId).select("+passwordHash");
      if (!user || !(await bcrypt.compare(current, user.passwordHash))) throw new HttpError(403, "wrong_password", "Current password is incorrect");
      user.passwordHash = await bcrypt.hash(next, BCRYPT_COST);
      user.tokenVersion += 1;
      user.mustChangePassword = false;
      await user.save();
      await AuthToken.deleteMany({ userId: user._id, kind: "refresh" });
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
