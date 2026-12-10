# MediBox Prescription Engine (Python)

Reads an uploaded prescription (JPEG / PNG / WebP / PDF) and returns **structured, confidence-scored, human-review-first** data.
Called only by the MediBox API (`apps/api`) over HTTP with a shared bearer token.

## What it does
1. **Preprocess** — EXIF rotation, PDF rendering, resize, deskew, denoise, CLAHE contrast; quality warnings (blur, low-res, low contrast). The original bytes are never changed.
2. **OCR** — pluggable backends; every available backend runs, the best is *primary* and the rest *cross-check* it:
   `rapidocr` (default, pip-only; Latin/Chinese models, **no Bangla, no handwriting**) and `tesseract` (if the binary is on PATH).
3. **Normalise & parse** — Bangla digits, OD/BD/TDS/QID/HS/SOS, `1+0+1` / `1-0-1` / `l+0+l` patterns, forms (tab/cap/syr/inj…), routes, food timing (a/c, p/c), durations (days/weeks/months), strengths (`500mg`, `125mg/5ml`), refill.
4. **Identify medicines** — fuzzy lookup against a *starter* lexicon (`app/data/lexicon.json`) → a `generic_suggestion` **next to** the printed name. The printed name is never replaced.
5. **Extract** patient, doctor (name, BMDC number, specialty), facility, date, diagnosis/complaints, advice, tests, follow-up, medicines.

## Optional Gemini second reader (hybrid)
Native OCR always runs and never depends on Gemini. `POST /v1/analyze` accepts form fields `mode` (`native` default | `smart` | `full`) and `gemini_consent` (`true|false`).
Gemini is called only when **mode ≠ native AND gemini_consent=true AND `GEMINI_ENABLED`≠0 AND `GEMINI_API_KEY` is set**; in `smart` mode only when the native reading is doubtful.
It returns structured, nullable fields (never guesses); `app/fusion.py` then compares both readings field by field. The response gains a `hybrid` block
(`gemini_used`, `skipped_reason`, `fusion_status`, per-field `native_result` / `gemini_result` / `final_result` / `status` / `review_required`, and `gemini_only_medicines`).
Conflicts leave `final_result` null and force review; Gemini-only medicines are never added. Any Gemini failure falls back to native-only. See [docs/HYBRID_OCR.md](../../docs/HYBRID_OCR.md).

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
python -m benchmark.run path/to/labelled_dataset --out report.json [--hybrid]
```
`--hybrid` (needs `GEMINI_API_KEY`; sends the dataset to Gemini, so use only data you may share) also runs native+Gemini and reports both side by side. It reports CER/WER (if a `text` transcription is provided), per-category accuracy and the **false-confident rate**.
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

## Handwriting models (local ONNX, optional)
`app/models/name_detector/v1` finds handwritten medicine-name regions; `app/models/handwriting_names/v1` names those it knows (78 medicines, closed vocabulary, explicit "unknown"). Each has a `meta.json` model card with metrics and a SHA-256 checked by tests. `HANDWRITING_MODELS=0` disables them. Honest limits and measured results: [docs/HYBRID_OCR.md](../../docs/HYBRID_OCR.md) sections 5-7. Training code: `training/` (`requirements-train.txt`).
