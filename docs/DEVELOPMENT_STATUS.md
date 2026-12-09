# Development status

_Updated 9 Dec 2026_

## Verified
| Check | Result |
|---|---|
| API integration tests (real MongoDB via mongodb-memory-server) — auth, family/caregivers, CRUD + isolation, labs, expenses, medicines/doses/stock, uploads, emergency ID, dashboard, account export/delete, super-admin seed, RBAC + org isolation, public directory, scan lifecycle with retries | 39 passed |
| Prescription engine pytest — parser, anti-invention rules, API auth/limits, PDF, real RapidOCR on a synthetic printed prescription | 22 passed |
| Full stack by hand: real engine over HTTP ← API worker ← upload; review gate (409/400 before confirm), 0 medicines auto-created; super-admin login | worked |
| Website: typecheck + production build; browser checks of landing, sign-up, dashboard, medicine form, scan-review screen | worked |
| Shared package tests (calculators, schedules, validation, i18n) | 51 passed |

## Removed
The previous Postgres-based backend, the old admin app and the mobile app. Features that existed only there and have **no MongoDB equivalent yet**: medicine catalogue/prices/interactions, blood donors/requests, health articles + CMS review, complaints/moderation, AI assistant, lab OCR/explain, medical summary, record share links, push/reminder dispatch, notification preferences, AI usage logs.

## Scope
Website only. Mobile app and old backend removed.

## Other gaps
Password-reset email sending · reminder delivery (push/email) · record share links · medicine catalogue + interaction warnings · directory UI on the website (API exists) · Bangla UI on the website · web automated tests · live Cloudinary/Atlas smoke tests · handwriting OCR evaluation and a real benchmark dataset · legal review of Privacy/Terms.
