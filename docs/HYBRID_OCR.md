# Hybrid prescription reading — audit, design and honest status

_Updated 10 Dec 2026. Branch `feature/hybrid-ocr`._

## 1. Audit of the starting point (verified in the repo, not assumed)

| Area | Finding |
|---|---|
| Stack | pnpm monorepo: Next.js 16 web, Express 5 + MongoDB API, FastAPI prescription engine, shared Zod package. (The README says MediBox; the git remote is named MediGuard — same repo.) |
| Native OCR | RapidOCR (ONNX, local) + optional Tesseract; OpenCV preprocessing (deskew, denoise, CLAHE); rule-based parser with a starter lexicon. **RapidOCR's bundled models are Chinese/English: there is no Bangla recognition model and no handwriting model.** |
| Gemini (before) | An OCR "backend" that sent the **whole image to Gemini whenever a key existed**, with no consent, no admin switch, no limits, free-text output used as a low-confidence cross-check. This was a privacy defect and was replaced. |
| RBAC | Already present and tested: `super_admin` / `admin`, per-organisation assignments with `view`/`edit`, audit log, suspension revokes sessions, admins cannot touch super admins. |
| Directory | Public API existed (`/api/v1/public/organizations`, active only, hours only when verified, geo search); **no public UI** until now. Admin CRUD exists (create/delete = Super Admin only; Admin edits assigned organisations). |
| Baseline tests | API 39 · engine 22 · shared 51 passing before any change. |
| Environment problems found | `pnpm typecheck` fails on this machine (Node 26 + hoisted linker cannot resolve each package's `tsc`; calling the root `typescript/bin/tsc` directly passes). Not caused by this work. |

## 2. What was built

### Engine (`services/prescription-engine`)
* `app/gemini.py` — consent-gated **structured** second reader: JSON-schema response, temperature 0, "never guess; illegible → null", alternatives allowed, key in a header only, timeout + bounded retry, no content logged (request id, latency, token counts only), output sanitised (`[illegible]` → null).
* `app/fusion.py` — field-level comparison. Never overwrites the native value; `final_result` is set only when evidence supports it.
  * agree → `agreed` (still `review_required` if the native read was doubtful or Gemini was unsure);
  * disagree → `conflicting`, `final_result = null`, both readings kept; look-alike medicine names (similarity 70–91) are *not* merged;
  * Gemini-only values → `candidate` (never added to the prescription; listed separately);
  * unit/decimal/duration differences are tagged **critical** (`critical_unit_mismatch` mg vs mcg, `critical_strength_mismatch` 0.5 vs 5, `critical_duration_mismatch`);
  * `gemini_confidence` is always `null` — model self-reports are not calibrated and are never shown as probabilities; Gemini can only **add doubt**.
* `app/pipeline.py` — modes `native | smart | full`. Gemini runs only if mode ≠ native **and** the request carries consent **and** `GEMINI_ENABLED` **and** a key exists. In `smart` mode it runs only when native confidence < 0.88, no medicines were found, any medicine needs review, or image quality is poor. Any Gemini failure (timeout, 429, bad JSON) degrades to native-only and adds the warning `gemini_unavailable`; the scan never fails because of Gemini.
* `app/preprocess.py` — added conservative perspective correction (only for a clear 4-corner page), 90° rotation detection, shadow/background flattening (only when lighting is clearly uneven), and optional debug dumps of each stage (`OCR_DEBUG_DIR`, contains patient data). Original bytes are never modified.
* `benchmark/run.py` — CER/WER, per-field and **per-category** accuracy, wrong-but-flagged share, **false-confident rate**, and a `--hybrid` mode that runs native and native+Gemini on the same files and reports both.

### API (`apps/api`)
* `PUT/GET /auth/consents/ai-processing` — explicit, versioned, revocable consent (`ai_processing`), audited. `/auth/me` exposes `aiProcessingConsent`.
* Super-admin settings (validated, audited): `gemini_enabled` (default **off**), `ocr_mode` (`native|smart|full`, default `native`), `gemini_daily_limit` (default 200; 0 = none). No secret can be stored through settings.
* The worker asks the engine for a hybrid mode only when **all** hold: admin switch on, mode ≠ native, consent active at upload **and** at processing time, daily budget not spent. Otherwise native-only, silently.
* The full engine output (including both readings per field) is stored in `ScanJob.result` unchanged; the user's edits live separately in `ScanJob.reviewed`.

### Website
* Scan review shows which readers ran (and why Gemini did not), per-field "both agree / conflicting / possible reading / unreadable" with both readings side by side, and lists Gemini-only medicines as unconfirmed possibilities. Confirming still requires ticking every medicine.
* Settings: AI-assistance consent card with a plain-language disclosure. Admin settings: switch, mode, daily limit.
* New public page `/directory` (server-rendered from the API; category, search, district, 24-hour filters; loading-free SSR, empty and error states; no hardcoded records).

## 3. Tests added (all pass)
Engine `test_hybrid.py` (20) · `test_preprocess.py` (4) · `test_benchmark.py` (2): mode gating, no-consent/no-key/disabled, Gemini timeout/429/invalid JSON, agreement, disagreement, mg-vs-mcg, decimal point, look-alike names, Gemini-only candidates, unreadable, key never in URL, retry behaviour, CER/WER and false-confident accounting.
API `hybrid.test.ts` (7): defaults to native; admin switch without consent sends nothing; consent without admin switch sends nothing; both → hybrid mode; revoke-before-processing; daily limit; settings validation and authority (regular user and plain admin get 403; secrets can't be set).

## 4. NOT done / not validated — read this before trusting the system
* **No accuracy number exists.** There is no labelled dataset in the repo, so CER/WER, medicine accuracy and the native-vs-hybrid comparison have **not been measured**. The harness is ready; the data is not.
* **Bangla OCR: not implemented.** The native engine cannot read Bangla script (RapidOCR default models). Bangla digits are normalised, nothing more. Candidates to benchmark: PaddleOCR Bangla / Tesseract `ben` / a fine-tuned recogniser — each needs a Bangla test set first.
* **Handwriting: not implemented natively.** No handwriting model was added, trained or benchmarked. Handwritten prescriptions currently rely on mandatory human review, and on Gemini if enabled and consented. Training would need a licensed, annotated dataset, an annotation workflow and a held-out test set — none exist yet.
* **Layout understanding** is rule-based (header/section keywords), not a layout-detection model; no region boxes, so "click a field → highlight it on the image" is **not** implemented.
* 180° (upside-down) pages are not corrected; PDF pages above `MAX_PAGES` are ignored; job cancellation and GPU tuning were not added. Model weights are pip-bundled (RapidOCR), not separately versioned.
* Gemini was exercised only against fakes — **never against the live API** (no key was available). The request shape follows the documented `generateContent` JSON-schema mode; verify with a real key and your chosen model before enabling.
* Per-image privacy: consent is account-level and covers the uploader; a family member's prescription is uploaded under that uploader's consent. Review whether that is sufficient for your legal context. Data-retention rules for scan files and a deletion job are not implemented.
* Admin policy gap vs. the brief: Admins can edit assigned organisations but only the Super Admin can create them. A `create` permission was not added.
* Web has no automated tests; the new UI was type-checked and built but not exercised in a browser.

## 5. First real measurement: "Doctor's Handwritten Prescription BD" dataset (11 Dec 2026)
Local copy, git-ignored (licence not verified). It holds 195 full prescription photos with YOLO boxes (`Dataset/`) and cropped **handwritten medicine-name images** with labels, split Training 3120 / Validation 780 / Testing 780 (78 distinct medicine names).

Native engine (RapidOCR, no training) on the held-out **Testing** crops (780 words, one run):

| Metric | Result |
|---|---|
| Exact name match | **6.5 %** |
| Similarity >= 80 % | 17.4 % |
| No text returned at all | 35.1 % |
| Mean character error rate | 69.6 % |
| Correct generic via lexicon lookup | 0.4 % |

Conclusion: the native reader is **not usable for handwritten medicine names**; for handwriting the system must depend on human review (and Gemini, unmeasured). Caveats: crops only, not full prescriptions; English names; the 78-name set is not a representative sample of all medicines.
Not yet done with this data: Gemini comparison (needs a key), a trained recogniser, the full-image set (boxes only, no transcriptions).

## 6. Handwriting models trained on that dataset (11 Dec 2026)
Code: `services/prescription-engine/training/`, runtime: `app/handwriting.py`, `app/name_detector.py`, weights + model cards: `app/models/*/v1/` (ONNX, CPU, no network; hash-checked by tests). Retrain: `pip install -r requirements-train.txt`, then `python -m training.train_detector "<dataset>" --out app/models/name_detector/v1` and `python -m training.train_word_classifier "<dataset>" --out app/models/handwriting_names/v1`.

**A. Name-region detector** (ImageNet-pretrained ResNet-18 + small decoder, 14 MB). Trained on 160 pages, tuned on 20, **tested once on 20 unseen pages (114 boxes)**: precision 0.80, recall 0.75, F1 0.78 at IoU 0.5. Validation F1 was only 0.63 (20 pages is a very small test; expect +-0.1). It finds *where* handwritten medicine names are; on the page tried by hand it found all 5. Boxes are drawn on the original in the review screen.

**B. Closed-vocabulary name recogniser** (small CNN, 2 MB, 78 medicine names + an explicit "unknown" class learned from 2,074 non-medicine writing crops). On the dataset's held-out Testing crops: top-1 **93.9 %**, top-3 96.9 %, none of 267 held-out non-medicine page crops accepted. **These crop numbers are optimistic**: the crops come from one pool and the train/test split looks random per crop, so near-duplicate augmentations of the same handwriting can sit on both sides.

**C. The honest result on real pages.** Run on the 1,086 labelled medicine-name boxes cut from the real prescription photos, **97 % are rejected as "unknown"**: the real pages mostly contain medicines outside the 78-name vocabulary (and a different writing domain). With the validation-tuned threshold (0.38) the model accepted 31 of them, 22 with probability < 0.65, and a hand test showed a confident wrong name ("Leptic" for "Folita"). So page-level acceptance now requires probability >= 0.85 (2 of 1,086 pass); everything else is shown only as "hard to read / not one I know" with closest guesses. Handwritten names are added as medicine rows **only** when accepted, with every other field empty and review forced.
=> The system can locate handwritten medicine names and correctly name the few it knows; it **cannot yet read arbitrary handwritten medicine names**. The page crops have no transcriptions, so a general recogniser cannot be trained or measured yet. `python -m training.export_crops_for_labelling` writes the 1,086 crops and a CSV to transcribe; ~2-5k transcribed crops would allow a CRNN/TrOCR fine-tune that is evaluated on held-out *pages*.


## 7. Open-set check (8 names withheld from training, same recipe)
On 80 test crops of the 8 withheld names, at the validation-tuned threshold (0.43) the model **wrongly accepted 65 %** as one of its known names (rejected 35 %). The explicit "unknown" class removes non-medicine writing (0 % of 267 accepted) but does **not** make it safe against other, unfamiliar medicine names. That is why the page-level bar was raised to 0.85 and why handwriting suggestions always require review. The effect of the 0.85 bar on unseen names was not re-measured. Closing this gap needs many more distinct names (a large lexicon and transcribed real crops), not more tuning.
