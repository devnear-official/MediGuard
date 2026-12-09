# Deployment & configuration

## Services
| Service | Runs | Needs |
|---|---|---|
| API | Node 20+ (`pnpm --filter @medibox/api start`, or build to JS) | MongoDB, Cloudinary, engine URL/token, JWT secret |
| Web | Node (`pnpm build:web && pnpm --filter @medibox/web start`) | `API_URL`, `NEXT_PUBLIC_SITE_URL` |
| Engine | Python 3.11+ (`uvicorn app.main:app`) | `ENGINE_TOKEN`; keep it on a private network |

## MongoDB Atlas
Create a cluster, a database user (least privilege, readWrite on `medibox`), allow your servers' IPs, set `MONGODB_URI`. Indexes are built on start in development; in production (`autoIndex:false` for builds) the API still runs `Model.init()` at boot — for very large collections create indexes via a maintenance step. Enable Atlas backups.

## Cloudinary
Set `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`. Uploads go to `<CLOUDINARY_FOLDER>/records/<memberId>` and `/scans/<memberId>` with delivery type **authenticated**; never make the folder public. Cloudinary has not been exercised against a live account in this repository's tests (the storage interface is tested with an in-memory implementation) — do a smoke test with a real upload after configuring.

## Super Admin
Set `SUPERADMIN_EMAIL` + `SUPERADMIN_PASSWORD` before the **first** start (or run `pnpm seed:superadmin`). Behaviour: creates one account with a bcrypt hash; a unique `superadmin_seeded` flag makes it permanent, so restarts never recreate/overwrite it, and if the email already belongs to a regular user it refuses and changes nothing. Remove the password from `.env` afterwards. New admins are created from **Admin → Admins** with a temporary password they must change at first sign-in.

## Prescription engine
`cd services/prescription-engine && pip install -r requirements.txt`, set `ENGINE_TOKEN` (= `PRESCRIPTION_SERVICE_TOKEN` in the API), run `uvicorn`. Health: `GET /health` lists OCR backends. Optional backends: Tesseract (binary on PATH) and Gemini (`GEMINI_API_KEY`, handwriting second opinion). The first RapidOCR run loads its models (a few seconds).

## Production checklist
HTTPS everywhere (cookies are `Secure` in production) · strong random secrets · CORS limited to your site · API rate limits are per-instance (use a shared store if you scale out) · the Next BFF's refresh de-duplication is per-instance too · set up log shipping and alerts on `scan analysis failed` · legal review of Privacy/Terms · password-reset email provider (`SMTP_URL` — **not implemented yet**; today the link is only logged in development).
