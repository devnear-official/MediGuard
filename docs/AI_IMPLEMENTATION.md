# AI implementation

## Services
| Service | Function | Input | Output schema |
|---|---|---|---|
| Prescription OCR | `prescription-scan` | Image/PDF from storage | `prescriptionExtractionSchema` |
| Lab report OCR | `lab-report-analyze` | Image/PDF | `labExtractionSchema` |
| Lab explanation | `lab-report-explain` | Confirmed results + sex + age (no name) | `labExplanationSchema` |
| Health assistant | `health-assistant` | Message, last 10 turns, optional member summary | `assistantReplySchema` |
| Medical summary | `medical-summary` | Member summary without name | `medicalSummarySchema` |

Schemas live in `packages/shared/src/validation/ai.ts` and are copied into `supabase/functions/_shared/ai-schemas.ts` (`pnpm sync:shared`; CI fails if stale).

## Pipeline (`_shared/gemini.ts`)
1. Per-user hourly rate limit (`ai_calls_last_hour`).
2. `generateContent` with a system instruction, `responseMimeType: application/json`, temperature 0.1–0.3, 45–60 s timeout.
3. One retry on 429/5xx, invalid JSON or schema mismatch.
4. Zod validation — anything that doesn't match is discarded.
5. Usage logged (feature, model, status, tokens, latency, error code). No content logged.

Model: `GEMINI_MODEL` (default `gemini-3.8-flash`). Changing models needs no code changes.

## Safety rules (in every user-facing prompt)
- Never diagnose, prescribe, start/stop medicines or change doses; such questions set `out_of_scope`.
- Emergency symptoms set `urgent` and point to **999**; the server also runs its own keyword check (Bangla + English) and the app shows an emergency banner.
- State uncertainty; no invented facts or sources; cite only WHO, DGHS, CDC, NHS, MedlinePlus, national labels; `url: null` if unsure.
- Use only the provided context.

## Human-in-the-loop
- OCR output is stored as `needs_review` with per-item confidence. Items below 0.6 are highlighted.
- The review screen requires a valid dose pattern for any item that will create a reminder.
- `confirm_prescription()` marks items `user_verified` and creates medications only for ticked items.
- Lab values must be confirmed (and can be corrected) before they appear in trends, summaries or explanations. Flags are computed by a database trigger from the printed range, not by the AI.
- A safety check (allergies + known interactions) runs before reminders are created.

## Privacy
- The assistant reads records only if the user turns on "Let AI use X's records" for that conversation (`ai_conversations.context_authorized`).
- Summaries/explanations strip the member's name; explanation sends only sex and age.
- Gemini API data-use terms must be reviewed for health data before launch (use a paid tier where prompts are not used for training).

## Evaluation (recommended before launch)
Build a labelled set of ≥ 200 de-identified Bangladeshi prescriptions and lab reports (printed + handwritten, Bangla + English). Track per-field precision/recall, and the rate of user corrections in production (`user_corrected`, edited items) per model version.
