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

## Hybrid OCR phase (branch `feature/hybrid-ocr`, 10 Dec 2026)
Verified: engine 48 passed · API 46 passed (39 + 7 hybrid/consent/settings) · shared 51 passed · web typecheck + production build OK.
Implemented: consent-gated Gemini structured second reader, field-level fusion, native/smart/full modes, admin controls + daily limit, user consent, review-UI comparison, preprocessing upgrades, benchmark with CER/WER + false-confident rate, public `/directory` page.
**Not validated / not built:** any accuracy figure, Bangla OCR, native handwriting model, layout model + field highlighting, live Gemini calls, retention job. See [HYBRID_OCR.md](HYBRID_OCR.md) section 4.

## Handwriting models (11 Dec 2026)
Trained locally on the supplied Doctor's Handwritten Prescription BD dataset: name-region detector (test F1 0.78 on 20 unseen pages) and a 78-name closed-vocabulary recogniser (93.9% on crop test split, optimistic). On real page crops 97% of names are outside its vocabulary and 65% of withheld names were wrongly accepted at the tuned threshold, so page acceptance needs probability >= 0.85. It does **not** read arbitrary handwriting. Details: [HYBRID_OCR.md](HYBRID_OCR.md) sections 5-7. Engine tests 61, API 46, shared 51; web build OK; website checked over HTTP against the real engine (a browser was not available).

## Removed
The previous Postgres-based backend, the old admin app and the mobile app. Features that existed only there and have **no MongoDB equivalent yet**: medicine catalogue/prices/interactions, blood donors/requests, health articles + CMS review, complaints/moderation, AI assistant, lab OCR/explain, medical summary, record share links, push/reminder dispatch, notification preferences, AI usage logs.

## Scope
Website only. Mobile app and old backend removed.

## Other gaps
Password-reset email sending · reminder delivery (push/email) · record share links · medicine catalogue + interaction warnings · directory UI on the website (API exists) · Bangla UI on the website · web automated tests · live Cloudinary/Atlas smoke tests · handwriting OCR evaluation and a real benchmark dataset · legal review of Privacy/Terms.
