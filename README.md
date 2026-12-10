# MediBox

**Your family's health, all in one place.** Private family health records, medicines, appointments, lab values, Emergency ID and a review-first prescription scanner.

| Part | Tech | Folder |
|---|---|---|
| Website (users + admin panel) | Next.js 16 · Tailwind 4 · React Query. Browser → Next BFF → API (tokens in httpOnly cookies) | `apps/web` |
| API | Node 20+ · Express 5 · **MongoDB (Mongoose)** · Zod · JWT + rotating refresh tokens | `apps/api` |
| File storage | **Cloudinary** (private/authenticated assets; MongoDB keeps references + metadata) | via `apps/api` |
| Prescription engine | **Python** · FastAPI · OpenCV · RapidOCR (+ optional Tesseract) · optional consent-gated Gemini second reader with a field-level fusion layer | `services/prescription-engine` |
| Shared code | Zod schemas, calculators, schedule logic, i18n | `packages/shared` |

This repository is website-only (the mobile app was removed). The API is plain REST + JWT, so a future app or device can reuse it.

MongoDB is the only database.

## Quick start (try it with no accounts at all)
```bash
pnpm install
pnpm dev:api:memory        # API on :4000 with an in-memory MongoDB + in-memory files (everything is lost on exit)
cp apps/web/.env.example apps/web/.env.local
pnpm dev:web               # website on :3000  →  landing page first
```

## Real setup
1. **MongoDB** — create a free Atlas cluster → *Connect → Drivers* → copy the URI. Allow your IP in *Network Access*.
2. **Cloudinary** — dashboard → *Settings → API Keys*: cloud name, API key, API secret.
3. **Secrets** — `cp apps/api/.env.example apps/api/.env` and fill in:
   `MONGODB_URI`, `JWT_ACCESS_SECRET` (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`),
   `CLOUDINARY_*`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD` (12+ chars, letters+numbers), `PRESCRIPTION_SERVICE_TOKEN` (24+ chars).
4. **Python engine**
   ```bash
   cd services/prescription-engine
   python -m venv .venv && .venv/Scripts/activate      # Linux/macOS: source .venv/bin/activate
   pip install -r requirements.txt
   cp .env.example .env                                  # ENGINE_TOKEN = the same value as PRESCRIPTION_SERVICE_TOKEN
   uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env
   ```
5. **Start** (three terminals): engine (above) · `pnpm dev:api` · `pnpm dev:web`.
6. **Super Admin** — created automatically on the first API start from `SUPERADMIN_EMAIL/PASSWORD` (or run `pnpm seed:superadmin`). It happens **once**: later starts never recreate it or reset its password. Remove `SUPERADMIN_PASSWORD` from `.env` afterwards. Sign in at `/login` → you land in `/admin`.

If Cloudinary or the engine isn't configured, uploads/scanning return a clear `503 … not configured` instead of failing silently.

## Verify
```bash
pnpm typecheck && pnpm test && pnpm build:web
```
`pnpm test` runs the API integration tests (real MongoDB via mongodb-memory-server; the first run downloads ~600 MB of `mongod`) and the engine's pytest suite.

## Documentation
[Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Database](docs/DATABASE_SCHEMA.md) · [API](docs/API_DOCUMENTATION.md) · [Security](docs/SECURITY.md) · [Prescription engine](services/prescription-engine/README.md) · [AI/engine notes](docs/AI_IMPLEMENTATION.md) · [Deployment](docs/DEPLOYMENT.md) · [Hybrid OCR design, tests & honest limits](docs/HYBRID_OCR.md) · [Status & known gaps](docs/DEVELOPMENT_STATUS.md) · [Product requirements](docs/PRODUCT_REQUIREMENTS.md)

## Medical safety
MediBox organises information. It does not diagnose, prescribe or change doses. Extracted prescription data is **never** treated as verified: the user reviews and confirms every medicine, and no schedule is created until they choose to. In an emergency call **999**. Privacy/Terms pages are drafts and need legal review before launch.
