import bcrypt from "bcryptjs";
import type { Config } from "../config";
import { User } from "../models/user";
import { Meta } from "../models/platform";

export type SeedResult = "skipped" | "already-seeded" | "created" | "conflict";

/**
 * One-time Super Admin creation from SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD.
 *  - Atomic + permanent: a unique "superadmin_seeded" flag is claimed first, so concurrent starts
 *    or later restarts can never create a second account, recreate a deleted one, or reset a password.
 *  - Never touches an existing user: if the email already belongs to someone, nothing is changed.
 *  - Only a bcrypt hash is stored; the env password is not kept anywhere.
 */
export async function ensureSuperAdmin(config: Config, log: { info: (m: string) => void; error: (o: object, m: string) => void }): Promise<SeedResult> {
  const { SUPERADMIN_EMAIL: email, SUPERADMIN_PASSWORD: password } = config;
  if (!email || !password) return "skipped";
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    log.error({}, "SUPERADMIN_PASSWORD must contain letters and numbers; super admin not created");
    return "skipped";
  }
  if (await User.exists({ roles: "super_admin" })) {
    await Meta.updateOne({ key: "superadmin_seeded" }, { $setOnInsert: { key: "superadmin_seeded" } }, { upsert: true });
    return "already-seeded";
  }
  try {
    await Meta.create({ key: "superadmin_seeded" });
  } catch (e: any) {
    if (e?.code === 11000) return "already-seeded"; // another process/run already did it
    throw e;
  }
  const lower = email.toLowerCase().trim();
  if (await User.exists({ email: lower })) {
    await Meta.deleteOne({ key: "superadmin_seeded" }); // allow a retry once the conflict is resolved
    log.error({ email: lower }, "SUPERADMIN_EMAIL already belongs to a regular account; refusing to modify it");
    return "conflict";
  }
  try {
    await User.create({
      email: lower, passwordHash: await bcrypt.hash(password, 12), fullName: config.SUPERADMIN_NAME,
      preferredLanguage: "en", roles: ["super_admin"], onboardingCompleted: true,
    });
  } catch (e) {
    await Meta.deleteOne({ key: "superadmin_seeded" });
    throw e;
  }
  log.info(`Super Admin created for ${lower}. You can remove SUPERADMIN_PASSWORD from .env now.`);
  return "created";
}
