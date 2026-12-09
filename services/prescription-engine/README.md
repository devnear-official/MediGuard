# MediBox Prescription Engine (Python)

Reads an uploaded prescription (JPEG / PNG / WebP / PDF) and returns **structured, confidence-scored, human-review-first** data.
Called only by the MediBox API (`apps/api`) over HTTP with a shared bearer token.

## What it does
1. **Preprocess** — EXIF rotation, PDF rendering, resize, deskew, denoise, CLAHE contrast; quality warnings (blur, low-res, low contrast). The original bytes are never changed.
2. **OCR** — pluggable backends; every available backend runs, the best is *primary* and the rest *cross-check* it:
   `rapidocr` (default, pip-only), `tesseract` (if the binary is on PATH), `gemini` (optional handwriting second opinion; needs `GEMINI_API_KEY`; unverified model text, low fixed confidence, cross-check only).
3. **Normalise & parse** — Bangla digits, OD/BD/TDS/QID/HS/SOS, `1+0+1` / `1-0-1` / `l+0+l` patterns, forms (tab/cap/syr/inj…), routes, food timing (a/c, p/c), durations (days/weeks/months), strengths (`500mg`, `125mg/5ml`), refill.
4. **Identify medicines** — fuzzy lookup against a *starter* lexicon (`app/data/lexicon.json`) → a `generic_suggestion` **next to** the printed name. The printed name is never replaced.
5. **Extract** patient, doctor (name, BMDC number, specialty), facility, date, diagnosis/complaints, advice, tests, follow-up, medicines.

## Safety rules (enforced in code and tests)
- **Nothing is invented.** Missing → `value: null` + flag `missing`. No default frequency, route, duration or dose.
- **Every field has `confidence` (0–1) and `flags`.** Confidence is a *heuristic* (OCR confidence × pattern certainty ± cross-check), **not a calibrated probability**.
- `needs_review` is set on any medicine with low OCR confidence, OCR digit fixes (`l`→`1`), ambiguity (two different dose patterns/frequencies/durations/strengths), conflicts (`1+0+1` vs `TDS`), unrecognised names, or no dosing info.
- `requires_review` is **always true**. The API never creates a medicine schedule until the user has reviewed and confirmed.
- Ink signatures are reported as `not_detectable_by_ocr` — never claimed.
- Prescription content is never written to logs.

## Accuracy
**No accuracy figure is claimed.** A 99.99% target cannot be asserted without verified testing on a large, representative set of real
(printed and **handwritten**) prescriptions. Use the harness:
```bash
python -m benchmark.run path/to/labelled_dataset --out report.json
```
It reports per-field exact-match accuracy and, more importantly, the share of **wrong values that were flagged** for review.
What has been tested so far: unit tests of the parser (text fixtures), API contract/auth/limits, and one smoke test on a clean synthetic printed prescription.
Handwriting and real-world photos are **not yet evaluated** — expect much lower accuracy there; the review step exists for that reason.

## Run
```bash
cd services/prescription-engine
python -m venv .venv && .venv/Scripts/activate        # Windows (Linux/macOS: source .venv/bin/activate)
pip install -r requirements.txt
cp .env.example .env                                   # set ENGINE_TOKEN (>= 24 chars); same value as PRESCRIPTION_SERVICE_TOKEN in apps/api/.env
uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env
python -m pytest -q tests                              # pip install -r requirements-dev.txt first
```
The service refuses to start without `ENGINE_TOKEN` (local experiments only: `ENGINE_ALLOW_NO_AUTH=1`). Bind to localhost / a private network; do not expose it publicly.

## API
`POST /v1/analyze` — `multipart/form-data`, field `file`; header `Authorization: Bearer <ENGINE_TOKEN>`.
`200` → schema in `app/schema.py` (mirrored by `apps/api/src/services/engine.ts`). `401` bad token · `413` > 10 MB · `415` unsupported type · `422` unreadable / no text · `5xx` retried by the API with back-off.
`GET /health` → backends available.

## Improving it
Replace `LEXICON_PATH` with a pharmacist-reviewed medicine list (brand → generic); add labelled samples and re-run the benchmark; add a handwriting-capable OCR backend and evaluate it with the same harness.
