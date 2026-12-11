# Prescription recognition (Python engine)

Details: [`services/prescription-engine/README.md`](../services/prescription-engine/README.md).

**Flow:** upload → Cloudinary (original untouched) → `scanjobs` queue → engine (`/v1/analyze`) → `needs_review` → user edits/ticks each medicine → `confirm` → Prescription + Record → *proposed* schedules → user creates medicines.

**Guarantees enforced in code/tests:** nothing invented (missing = `null` + `missing`); field-level confidence + flags; `requires_review` always true; confirm requires every medicine `verified:true`; no schedule before confirmation; OCR digit fixes, ambiguities and conflicts are flagged; lexicon matches are suggestions only.

**Accuracy:** no figure is claimed. A 99.99% target needs verified benchmarking on a large, representative, human-labelled set of real printed *and handwritten* prescriptions — use `python -m benchmark.run`. Current evidence: parser unit tests, API contract tests, and a smoke test on a clean synthetic printed prescription (all medicines extracted). Handwriting and real photos are unevaluated and expected to be far worse; that is why review is mandatory.

**Hybrid mode (new):** native OCR first; an optional, consent-gated Gemini second reader returns structured fields and `fusion.py` compares them per field (conflicts → no final value + review; Gemini-only → candidate, never added). Super Admin controls `gemini_enabled`, `ocr_mode`, `gemini_daily_limit`. Details, tests and limits: [HYBRID_OCR.md](HYBRID_OCR.md).

**Not built:** the previous Gemini assistant, lab-report OCR/explain and medical summary (they belonged to the removed backend). Lab values can be entered manually (flags computed from the printed range).
