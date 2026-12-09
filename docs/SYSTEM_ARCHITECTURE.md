# System architecture

```
Browser ──► apps/web (Next.js)
              ├─ /api/auth/*   login/register/logout → sets httpOnly cookies (access 15 min, refresh 30 d)
              └─ /api/proxy/*  forwards to the API with the Bearer token; refreshes once, shared across parallel requests
                         │
                         ▼
                   apps/api (Express) ──► MongoDB   (all data)
                         │            ──► Cloudinary (files; authenticated delivery; API streams after access checks)
                         └──► services/prescription-engine (FastAPI, bearer token) — OCR + extraction
```

## Principles
- **Authorization lives only in the API.** Every member-scoped route calls `requireMemberAccess` (owner 4 · manager 3 · editor 2 · viewer 1). Documents are always queried with the authorized `memberId` from the URL, so a valid id of someone else's document is a 404 (no IDOR). Admin roles never grant access to medical data.
- **Roles**: `super_admin` (seeded once; manages admins, organizations, settings, audit) and `admin` (only organizations assigned to them, with `view`/`edit` per organization). Org checks are in `routes/admin.ts → orgPerm`.
- **Files**: type verified from magic bytes; stored in Cloudinary as `authenticated` assets (not public URLs); MongoDB keeps `publicId`, `url`, mime, size. Deleting a record keeps the asset if a scan still references it (and vice-versa).
- **Prescription scanning** is a durable job queue in MongoDB (`scanjobs`): claim → engine → `needs_review` → user review → `confirm` (creates the Prescription + Record) → *proposals only* (`schedule-preview`) → user explicitly creates medicines. Transient engine errors retry with exponential back-off (3 attempts); errors are stored (sanitised) on the job and logged.
- **No fake data / no fabricated responses.** Missing integrations return `503 *_not_configured`.
- **Mobile/device ready**: the API is plain REST + JWT; a mobile client or a physical device can use it as-is.
