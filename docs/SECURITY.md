# Security & privacy

**Implemented and covered by tests** (`apps/api/src/__tests__`):
- bcrypt password hashing; strong-password rules; identical errors for unknown email vs wrong password; password reset is single-use and ends all sessions.
- Short-lived access JWT + rotating refresh tokens with reuse detection; `tokenVersion` revokes sessions on password change/suspension; temporary-password accounts are confined to `change-password`.
- Server-side authorization on every route; member-scoped queries always filter by the authorized member id; foreign ids return 404; mass-assignment blocked (zod strips unknown keys; roles/status unreachable from profile updates); query-operator injection blocked (filters accept strings only).
- Role model: Super Admin (seeded once) and Admins limited to explicitly assigned organizations with per-org `view`/`edit`; admins cannot touch super-admin accounts, other organizations, settings, audit, stats; admin routes expose no medical data.
- Uploads: magic-byte type check, 10 MB cap, private (authenticated) Cloudinary assets, access-checked streaming, `nosniff`, restrictive CSP for images; the Python engine accepts only its bearer token (constant-time compare) and refuses to start without one.
- Emergency ID: off by default, token hashed, only chosen fields, `no-store`, access logged, rotation/disable.
- Web: tokens only in httpOnly cookies; same-origin check on unsafe methods; security headers; `no-store` on `/app` and emergency pages.
- Logging: no health content, tokens or passwords; audit log stores actions + ids only.

**Not done / caveats:** no external penetration test; rate limiting is in-process; no email verification or MFA; Cloudinary and Atlas integrations are untested against live accounts here; MediBox has **not** been assessed against any healthcare-compliance regime (do not claim compliance); Privacy/Terms are drafts needing legal review.
