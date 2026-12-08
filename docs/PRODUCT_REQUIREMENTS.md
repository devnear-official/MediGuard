# Product requirements

## Vision
A trustworthy, Bangla-first app where a family manages everyone's health — records, medicines, reports, emergencies — on an affordable Android phone with patchy internet.

## Users
| Persona | Needs |
|---|---|
| Family organiser (often an adult child caring for parents) | Keep each person's records apart, remind parents to take medicines, see if doses were missed |
| Patient with a chronic condition | Daily medicine checklist, refill warnings, BP/glucose tracking, report history |
| Caregiver (relative, nurse) | Invited access to one person, scoped to view/edit/manage |
| First responder / bystander | Scan a QR to see blood group, allergies, emergency contacts — no app needed |
| Blood seeker / donor | Find compatible donors nearby without exposing donors' phone numbers |
| Staff (admin, content manager, medical reviewer, support) | Run directories, catalogue, content and moderation — never see private records |

## Principles
1. **Bangla first.** Default language is Bangla; every string exists in both languages (enforced by tests). Bangla digits are accepted in every numeric field.
2. **Safety over convenience.** AI never writes medical data without user confirmation; it never diagnoses or changes doses; emergencies point to 999.
3. **Privacy by design.** Private by default, least privilege, data minimisation in AI prompts, audit logs without medical content.
4. **Works on low-end Android, offline.** Small bundle, compressed uploads, cached data, local reminders, offline wallet.
5. **Honest data.** Directory and catalogue entries show "unverified" until staff verify them against a named source. No fabricated prices.

## Functional scope (modules A–S)
| Module | Summary |
|---|---|
| A Authentication | Email/password sign-up with confirmation, sign-in, PKCE password reset, profile, sign-out (clears cached data), account deletion, data export |
| B Family | Multiple members with relationships; caregiver invites by code bound to the invitee's email; viewer/editor/manager levels; revoke; profile switcher |
| C Records | Upload photo/PDF (compressed), types, search (full-text incl. OCR text), allergies, conditions & surgeries, doctor visits, time-limited share links |
| D Prescription scanner | Camera/gallery/PDF → Gemini extraction → editable review (low-confidence flags, catalogue matches) → confirm → optional reminders |
| E Medicine management | Schedules (daily, weekdays, every N days, as needed), take/skip, stock auto-decrement, refill prediction, expiry, history & adherence |
| F Medicine database | Brand/generic/strength/form/manufacturer, verified prices with source/date, interaction + allergy checks before adding |
| G/H Hospital & pharmacy finder | Distance search, type filters, 24/7, call & directions; district fallback without location; stock where partners report it |
| I Blood donors | Registration with consent, coarse location, compatible-group search, contact reveal only if donor opts in (else donor is notified), rate limits, requests, reporting & moderation |
| J Calculators | BMI (WHO Asian cut-offs), IBW, BMR/TDEE/calorie target, water, pregnancy due date, child growth z-scores (WHO LMS) |
| K Education | Bilingual articles, categories/search, bookmarks, admin CMS with mandatory medical review |
| L Tracking | Weight, height, BP, glucose, heart rate, SpO₂, temperature; charts; goals |
| M AI assistant | Bangla/English chat, opt-in use of a member's records per conversation, safety rules, emergency detection |
| N Lab analyzer | Extraction → user correction → confirmation → server-side flags → trends → Bangla/English explanation |
| O Emergency ID | QR → public page with owner-chosen fields, rotation/revocation, access log, owner notified |
| P Timeline | Unified history across records, prescriptions, visits, labs, medicines, appointments, conditions, measurements |
| Q Visit preparation | Summary (AI + structured fallback), questions list, PDF export |
| R Offline wallet | Selected documents downloaded to the phone; emergency summary from cache; sync |
| S Expenses | Categories, member filter, 6-month stacked chart; doctor fees from visits added automatically |

## Non-functional requirements
- Android 8+ phones with 2–3 GB RAM; JS bundle ≈ 6.5 MB Hermes bytecode; only one icon font bundled.
- Touch targets ≥ 44–48 dp; font scaling up to 1.6×; screen-reader labels on interactive elements.
- Every screen has loading, empty, error and success states.
- p95 API latency < 500 ms for non-AI requests; AI requests time out at 45–60 s with a retry.

## Out of scope for v1
Doctor/clinic accounts, telemedicine, payments, insurance claims, HL7/FHIR exchange, wearables.
