# REST API (`/api/v1`)

JSON; `Authorization: Bearer <access token>`. Errors: `{ "error": { "code", "message", "details?" } }`. Lists are paginated (`page`, `limit ≤ 100`).
Unknown/foreign ids → `404`; visible-but-not-permitted → `403`.

## Auth — `/auth`
`POST register · login · refresh · logout · forgot-password · reset-password · change-password` · `GET/PATCH me`.
Refresh tokens rotate; reuse of a used token revokes the whole family. Accounts flagged `mustChangePassword` get `403 password_change_required` everywhere except `change-password`, `me`, `logout`.
Wrong password on `change-password` / `account/delete` → `403 wrong_password` (never 401).

## Family & caregivers
`/family-members` — `GET, POST`, `GET/PATCH/DELETE /:id` (delete = owner; `self` can't be deleted)
`/family-members/:id/caregivers` — `GET, POST` (owner; returns the one-time invite code), `DELETE /:permissionId`
`POST /caregiver-invites/accept` `{code}`

## Member data — `/members/:memberId/…`
Resources (list/get = viewer, create/update = editor, delete = manager): `records`, `prescriptions`, `allergies`, `conditions`, `visits`, `appointments`, `metrics`, `goals`, `expenses`, `labs`.
Extras: `PUT|GET records/:id/file` (≤10 MB; JPEG/PNG/WebP/PDF; Cloudinary) · `labs-trend?test=` · `expenses-summary?year=` · `timeline` · `emergency` (+ `POST|DELETE emergency/link`, owner).
Medicines: `GET|POST medications`, `GET|PATCH|DELETE medications/:id` (schedules embedded & editable; optional `prescriptionId` of a **confirmed** prescription), `POST medications/:id/logs` (idempotent; adjusts stock), `GET doses?from&to` (≤31 days), `GET adherence?days=`.

### Prescription scans — `/members/:memberId/scans`
| Call | Meaning |
|---|---|
| `PUT scans` (raw body) | upload original → `202 {scan}` status `queued`. `503` if Cloudinary/engine not configured or scanning disabled by the Super Admin |
| `GET scans`, `GET scans/:id`, `GET scans/:id/file` | list, detail (`result` = raw engine output, `reviewed` = draft), original (streamed, access-checked) |
| `PATCH scans/:id/review` | save corrected draft (does **not** confirm) |
| `POST scans/:id/confirm` | every medicine must have `verified:true` → creates Prescription + Record. **No medicines/schedules are created** |
| `GET scans/:id/schedule-preview` | `409` until confirmed; then *proposals* only (`manual:true` + reason when ambiguous) |
| `POST scans/:id/reject` · `POST scans/:id/retry` · `DELETE scans/:id` | reject / re-queue a failed scan / delete (manager) |

## Platform
`GET /dashboard` · `GET /notifications`, `POST /notifications/read-all`, `POST /notifications/:id/read` · `GET /account/export` · `POST /account/delete {password}`

## Public
`GET /public/emergency/:token` (rate-limited, `no-store`; only fields the owner enabled) · `GET /public/organizations?type&district&q&emergency&lat&lng&radiusKm` · `GET /public/organizations/:id` (active only; hours only if verified)

## Admin — `/admin` (`super_admin` or `admin`)
- Any staff: `GET me`, `GET organizations`, `GET|PATCH organizations/:id` — **admins only see/edit assigned organizations**, per-org `view`/`edit`; type/status/verification are Super-Admin-only; changing hours clears `hoursVerified`.
- Super Admin only: `POST|DELETE organizations`, `GET organizations/:id/admins`, `GET|POST admins`, `PATCH|DELETE admins/:id`, `PUT admins/:id/assignments`, `GET users`, `PATCH users/:id/status`, `GET stats`, `GET audit`, `GET|PUT settings` (`registration_open`, `scan_enabled`, `maintenance_mode`).
- The Super Admin account cannot be modified or deleted through these routes.

## Engine contract (API → `services/prescription-engine`)
`POST /v1/analyze` multipart `file`, `Authorization: Bearer <ENGINE_TOKEN>` → schema v1 (`apps/api/src/services/engine.ts` validates it; mismatches fail the job without retry).


## AI-assistance consent and OCR policy (added with the hybrid reader)
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/auth/consents/ai-processing` | signed-in user | `{ granted, version }` |
| PUT | `/auth/consents/ai-processing` | signed-in user | body `{ granted: boolean, version }`; `version` must equal the current disclosure version, else 400. Audited. |
| GET/PUT | `/admin/settings` | Super Admin | adds `gemini_enabled` (bool, default false), `ocr_mode` (`native`\|`smart`\|`full`, default `native`), `gemini_daily_limit` (int 0–100000, default 200). Invalid values/unknown keys → 400. |

Scan results (`GET /members/:id/scans/:scanId`) gain `ocrMode` and `result.hybrid` (see docs/HYBRID_OCR.md).
