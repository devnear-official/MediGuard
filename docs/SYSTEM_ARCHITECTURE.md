# System architecture

```
┌────────────────────────┐        ┌─────────────────────────────┐
│ Mobile app (Expo)      │        │ Admin panel (Next.js 16)    │
│ • anon key only        │        │ • anon key only             │
│ • RLS-scoped queries   │        │ • Server Actions as staff   │
│ • local reminders      │        │ • /e/[token] public page    │
└──────┬───────┬─────────┘        └──────┬──────────────────────┘
       │ REST/RPC (PostgREST)            │
       │       │ Edge Functions (JWT)    │
┌──────▼───────▼─────────────────────────▼──────────────────────┐
│ Supabase                                                       │
│  Auth (email, PKCE) · Storage (private buckets)                │
│  Postgres: tables + RLS + SECURITY DEFINER RPCs + triggers     │
│  Edge Functions (Deno): AI, sharing, export, deletion, cron    │
└──────────────────────────────┬─────────────────────────────────┘
                               │ server-side only
                        ┌──────▼──────┐   ┌────────────────┐
                        │ Gemini API  │   │ Expo Push API  │
                        └─────────────┘   └────────────────┘
```

## Key decisions
| Decision | Why |
|---|---|
| **Postgres is the API.** Most reads/writes go straight to PostgREST, guarded by RLS; cross-boundary operations are `SECURITY DEFINER` functions that check `auth.uid()` themselves. | One enforcement point; the admin panel and mobile app can't diverge on permissions. |
| **Access via `member_access_level()`** (0 none → 4 owner) used by every member-scoped policy. | Caregiver levels, linked accounts and expiry are handled in one tested function. |
| **No service-role key in any client**, including the admin panel. | A compromised admin session can only do what that staff role can do in SQL. |
| **Edge Functions use the caller's JWT** (`userClient`) for all user data; the service role is used only for usage logs, share-link resolution, deletion and cron. | AI features can never read data the user couldn't. |
| **Local medicine reminders** (expo-notifications) rebuilt from data; server pushes only appointments, refills, follow-ups and caregiver alerts. | Reminders work offline; no duplicates. |
| **Offline**: persisted TanStack Query cache (7 days), offline dose queue (idempotent upserts on `(medication_id, scheduled_for)`), offline wallet files. | Patchy connectivity. |
| **Shared package** with generated DB types, Zod schemas, schedule maths and i18n; AI schemas & schedule code copied into Deno by `scripts/sync-shared.mjs` (CI checks the copy). | One source of truth across mobile, admin and server. |
| **No heavy map SDK.** Distance search in SQL (haversine + bounding box), directions via the phone's maps app. | Bundle size, no Google Maps key needed on device. |
| **Monorepo** with pnpm workspaces (hoisted for React Native). | Shared code, single lockfile. |

## Mobile structure
```
apps/mobile/src
  app/                 Expo Router routes
    _layout.tsx        fonts, providers, Stack.Protected guards (onboarding → auth → app)
    (auth)/            sign-in, sign-up, forgot-password
    (app)/(tabs)/      Home · Records · Medicines · Explore · Profile
    (app)/…            scan, labs, assistant, emergency, family, blood, calculators, tracking, …
  api/                 TanStack Query hooks per domain (typed with generated Database types)
  components/ui/       design system: Text, Button, Card, Badge, forms (RHF + zod), states
  lib/                 supabase client (encrypted session), notifications, upload, wallet, location, i18n
  stores/              zustand: app (language, active member, dose slots), auth
  theme/tokens.js      colours shared by Tailwind and JS
```

## Admin structure
```
apps/admin/src
  proxy.ts             session refresh + redirect to /login (Next 16 "proxy", formerly middleware)
  app/login            staff sign-in (rejects non-staff)
  app/(dashboard)/     dashboard, users, content, directory/[kind], medicines, moderation, complaints, ai, audit
  app/e/[token]        public Emergency ID page (no auth)
  lib/auth.ts          getStaff/requireCapability (UI guard; DB is the real guard)
```

## Data flow: prescription scan
1. App compresses the photo (≤1800 px JPEG) and uploads to `medical-records/{member}/{uuid}.jpg` (storage RLS checks the member).
2. App inserts a `medical_records` row, then calls `prescription-scan`.
3. Function downloads the file **as the user**, calls Gemini with a strict prompt, validates the JSON with Zod, suggests catalogue matches, and stores a `prescriptions` row in `needs_review` with unverified items.
4. User edits/approves on the review screen → `confirm_prescription()` (runs as the user) writes verified items and, only for ticked items, medications + schedules.
5. App rebuilds local reminders.
