# Development status

_Last updated: 8 December 2026_

## Summary
Phases 1–4 are implemented and verified to the extent possible without a live Supabase project; Phase 5 testing covers unit, database/RLS and server-function tests, plus production builds of both apps. What remains is mostly work that needs real infrastructure, credentials, verified reference data or legal/clinical sign-off.

## Verification (all green on the last run)
| Check | Command | Result |
|---|---|---|
| Shared logic unit tests (calculators, schedules, refill, lab flags, formatting, validation, i18n completeness) | `pnpm --filter @medibox/shared test` | 51 passed |
| Mobile tests (error mapping, every `t("…")` key exists, Bangla complete) | `pnpm --filter @medibox/mobile test` | 6 passed |
| Admin tests (form parsing, DB error masking, role rules) | `pnpm --filter @medibox/admin test` | 6 passed |
| Edge Function tests (CORS/method/error handling, payload limits, safety prompts, AI schema) | `pnpm test:functions` | 5 passed |
| Migrations + RLS/business-logic tests on PostgreSQL 16 | `pnpm test:db` | 76 passed |
| TypeScript: shared, mobile, admin; Deno check of all functions | `pnpm typecheck` | clean |
| Admin production build (Next.js 16) | `pnpm build:admin` | success |
| Mobile production Android bundle (Metro/Hermes) | `pnpm bundle:mobile` | success (~6.5 MB) |
| Shared code copies in Deno are current | `pnpm check:sync` | clean |

## Phase status
| Phase | Status |
|---|---|
| 1 Foundation — monorepo, Expo app, Next.js admin, Supabase schema, auth, design system, onboarding, dashboard | ✅ Done |
| 2 Core — family & caregivers, records, prescriptions, medicines, notifications, calculators, hospital/pharmacy finder, blood donors | ✅ Done |
| 3 AI & advanced — scanner, assistant, lab analyzer, timeline, Emergency ID, offline wallet, expenses, visit prep, appointments | ✅ Done (AI needs a Gemini key to run) |
| 4 Admin & integrations — dashboard, users/roles, CMS with medical review, directories, catalogue & prices, moderation, complaints, AI usage, audit log | ✅ Done |
| 5 Testing & optimisation | 🟡 Automated tests above; device/E2E testing pending (see below) |

## Not yet verified / requires external setup
- **Running against a real Supabase project.** This environment had no Supabase stack, so PostgREST/Storage/Auth/Edge runtime were not exercised end to end. Database logic was tested directly in Postgres with a Supabase-compatible stub; functions were type-checked and unit-tested.
- **Gemini calls** were not executed (no API key). Prompt quality and extraction accuracy on real Bangladeshi prescriptions must be evaluated (see `AI_IMPLEMENTATION.md`).
- **On-device testing** (Android low-end phones, iOS) — the bundle builds, but no emulator/device run was possible here. Add Maestro or Detox E2E flows for: sign-up → add member → scan → confirm → reminder fires → mark taken offline → sync.
- **Push notifications** need an EAS project id and FCM credentials.
- **Reference data**: only clearly-labelled demo rows are seeded. Hospitals, pharmacies, medicines, prices, interactions and WHO growth tables must be imported from verified sources.

## Known limitations
- Medicines can be paused, finished, stocked or deleted, but an existing schedule can't be edited yet (delete and re-add).
- Records can't be edited after upload (delete and re-add); no multi-page document stitching.
- Health-goal reminders (`health_goals.reminder_time`) are stored but not yet scheduled.
- Pharmacy medicine availability depends on partners populating `pharmacy_inventory`; there's no partner API yet.
- The assistant does not stream responses; long answers appear after a few seconds.
- In-app maps are not embedded (directions open the phone's maps app) — intentional for size; an embedded map can be added later.
- The admin panel is English-only (staff tool); article content is bilingual.
- Bangla full-text search uses Postgres `simple` config plus title substring match; a dedicated Bangla stemmer is not available in Postgres.
- `pharmacies.opening_hours` is shown only when `hours_verified`; there's no "open now" calculation yet.

## Next steps (suggested order)
1. Create Supabase staging project, deploy, and run the app on a mid-range Android device.
2. Import verified directory/catalogue data; recruit a medical reviewer for launch articles.
3. Run the AI evaluation set; tune prompts; decide model tier.
4. E2E tests + crash reporting (Sentry) + analytics with consent.
5. Legal review and Bangla/English privacy policy; then closed beta.
