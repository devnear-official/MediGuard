import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  WEB_URL: z.string().default("http://localhost:3000"),
  SMTP_URL: z.string().optional(),
  // One-time Super Admin seed (see scripts/seed-superadmin.ts). Optional: nothing is seeded if absent.
  SUPERADMIN_EMAIL: z.string().email().optional(),
  SUPERADMIN_PASSWORD: z.string().min(12, "SUPERADMIN_PASSWORD must be at least 12 characters").optional(),
  SUPERADMIN_NAME: z.string().default("Super Admin"),
  // Cloudinary (all uploads). Features that need it report "not configured" until all three are set.
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  CLOUDINARY_FOLDER: z.string().default("medibox"),
  // Python prescription engine (services/prescription-engine)
  PRESCRIPTION_SERVICE_URL: z.string().url().optional(),
  PRESCRIPTION_SERVICE_TOKEN: z.string().min(24, "PRESCRIPTION_SERVICE_TOKEN must be at least 24 characters").optional(),
  // Direct Gemini API prescription reader (used instead of Python when enabled)
  GEMINI_API_KEY: z.string().min(10).optional(),
  GEMINI_MODEL: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_FALLBACK_MODEL: z.string().default("gemini-flash-lite-latest"),
  GEMINI_DIRECT: z.enum(["auto", "always", "off"]).default("auto"),
  PRESCRIPTION_WORKER: z.enum(["on", "off"]).default("on"),
});

export type Config = z.infer<typeof schema>;

/** Parses environment variables once; fails fast with a readable message. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid configuration: ${msg}`);
  }
  return parsed.data;
}
