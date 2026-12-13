import "dotenv/config";
/**
 * One-time Super Admin seed:  pnpm --filter @medibox/api seed:superadmin
 * Reads SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD from .env. Safe to run repeatedly — it never recreates
 * or overwrites an existing account. (The API also runs this automatically on first start.)
 */
import mongoose from "mongoose";
import { loadConfig } from "../src/config";
import { ensureSuperAdmin } from "../src/services/seed";

const config = loadConfig();
await mongoose.connect(config.MONGODB_URI);
const result = await ensureSuperAdmin(config, { info: (m) => console.log(m), error: (o, m) => console.error(m, o) });
console.log(`Result: ${result}`);
await mongoose.disconnect();
process.exit(result === "conflict" ? 1 : 0);
