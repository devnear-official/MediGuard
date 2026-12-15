# Deployment & configuration

## Services
| Service | Runs | Needs |
|---|---|---|
| API | Node 20+ (`pnpm --filter @medibox/api start`, or build to JS) | MongoDB, Cloudinary, `GEMINI_API_KEY`, JWT secret |
| Web | Node (`pnpm build:web && pnpm --filter @medibox/web start`) | `API_URL`, `NEXT_PUBLIC_SITE_URL` |

## MongoDB Atlas
Create a cluster, a database user (least privilege, readWrite on `medibox`), allow your servers' IPs, set `MONGODB_URI`. Indexes are built on start in development; in production (`autoIndex:false` for builds) the API still runs `Model.init()` at boot — for very large collections create indexes via a maintenance step. Enable Atlas backups.

## Cloudinary
Set `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET`. Uploads go to `<CLOUDINARY_FOLDER>/records/<memberId>` and `/scans/<memberId>` with delivery type **authenticated**; never make the folder public. Cloudinary has not been exercised against a live account in this repository's tests (the storage interface is tested with an in-memory implementation) — do a smoke test with a real upload after configuring.

## Super Admin
Set `SUPERADMIN_EMAIL` + `SUPERADMIN_PASSWORD` before the **first** start (or run `pnpm seed:superadmin`). Behaviour: creates one account with a bcrypt hash; a unique `superadmin_seeded` flag makes it permanent, so restarts never recreate/overwrite it, and if the email already belongs to a regular user it refuses and changes nothing. Remove the password from `.env` afterwards. New admins are created from **Admin → Admins** with a temporary password they must change at first sign-in.

## Prescription reading
Done by the API itself through the Gemini API (`GEMINI_API_KEY`, `GEMINI_MODEL`). There is no separate engine service.

## Hosting on Vercel (two projects, one repo)
```
apps/web   -> Vercel project "medibox-web"  (Next.js)         Root Directory: apps/web
apps/api   -> Vercel project "medibox-api"  (Express, bundled) Root Directory: apps/api
```
1. **API project** — Import the repo, set *Root Directory* = `apps/api`. `apps/api/vercel.json` runs `pnpm build`, which bundles `src/vercel.ts` into `api/index.js` (a single serverless function; every path is rewritten to it). Environment variables: `MONGODB_URI`, `JWT_ACCESS_SECRET`, `CORS_ORIGINS` (the web URL), `WEB_URL`, `CLOUDINARY_*`, `GEMINI_API_KEY`, `SUPERADMIN_EMAIL`, `SUPERADMIN_PASSWORD`. Check `https://<api>.vercel.app/health`.
2. **Web project** — *Root Directory* = `apps/web`, framework Next.js. Variables: `API_URL` = the API project's URL, `NEXT_PUBLIC_SITE_URL` = the web URL.
3. **MongoDB Atlas** — *Network Access* must allow Vercel (functions have no fixed IP): add `0.0.0.0/0` and rely on the strong database password.
4. Run `pnpm --filter @medibox/api db:check` locally against the same `MONGODB_URI` first.

Serverless notes: the MongoDB connection is cached between warm invocations; prescription analysis runs after the response via `waitUntil` (max 60 s, see `functions` in `apps/api/vercel.json`; Hobby plans cap functions lower, so use Pro for scanning); request bodies are limited to 4.5 MB on Vercel, so large scans must be compressed client-side; there are no background timers, so queued scans only progress when the API is called.

## Production checklist
HTTPS everywhere (cookies are `Secure` in production) · strong random secrets · CORS limited to your site · API rate limits are per-instance (use a shared store if you scale out) · the Next BFF's refresh de-duplication is per-instance too · set up log shipping and alerts on `scan analysis failed` · legal review of Privacy/Terms · password-reset email provider (`SMTP_URL` — **not implemented yet**; today the link is only logged in development).
