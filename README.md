# MediBox — মেডিবক্স

**Your Family's Health, All in One Place. · আপনার পরিবারের স্বাস্থ্য, এক জায়গায়।**

MediBox is a Bangla-first family healthcare app for Bangladesh. People keep prescriptions, reports and medicines for everyone they care for; get dose reminders that work offline; scan prescriptions and lab reports with AI (always confirmed by the user); find hospitals, pharmacies and blood donors; and carry an Emergency Medical ID that first responders can open by scanning a QR code.

| Part | Tech | Folder |
|---|---|---|
| Mobile app (Android first, iOS) | Expo SDK 58 · React Native 0.88 · Expo Router · NativeWind · TanStack Query · Zustand · React Hook Form · Zod | `apps/mobile` |
| Admin panel | Next.js 16 · Tailwind CSS 4 · Server Actions | `apps/admin` |
| Backend | Supabase: Postgres 15+, Auth, Storage, Row Level Security, Edge Functions (Deno) | `supabase/` |
| AI | Gemini (server-side only) with schema-validated structured output | `supabase/functions` |
| Shared code | Types (generated from the schema), Zod schemas, calculators, schedule logic, Bangla/English strings | `packages/shared` |

## Quick start

```bash
# Requirements: Node 20+, pnpm 10, Supabase CLI, (optional) Deno 2 and PostgreSQL 16 for tests
pnpm install

# 1. Backend (local Supabase via Docker)
supabase start                      # applies supabase/migrations and supabase/seed/seed.sql
supabase functions serve --env-file supabase/functions/.env   # copy .env.example first

# 2. Mobile
cp apps/mobile/.env.example apps/mobile/.env   # fill in URL + anon key printed by `supabase start`
pnpm dev:mobile                                # needs a development build (see docs/DEPLOYMENT.md)

# 3. Admin
cp apps/admin/.env.example apps/admin/.env.local
pnpm dev:admin                                 # http://localhost:3000
```

Make yourself a super admin (local SQL editor):
```sql
insert into public.user_roles (user_id, role) select id, 'super_admin' from auth.users where email = 'you@example.com';
```

## Verifying everything

```bash
pnpm verify        # sync check → typecheck (TS + Deno) → unit tests → DB/RLS tests → admin build
pnpm test:db       # spins up a throw-away Postgres, applies all migrations + seed, runs 76 RLS/logic tests
pnpm bundle:mobile # production Android bundle with Metro
pnpm gen:types     # regenerate packages/shared/src/types/database.ts from the migrations
```

## Documentation

- [Product requirements](docs/PRODUCT_REQUIREMENTS.md)
- [System architecture](docs/SYSTEM_ARCHITECTURE.md)
- [Database schema](docs/DATABASE_SCHEMA.md)
- [API documentation](docs/API_DOCUMENTATION.md)
- [Security & privacy](docs/SECURITY.md)
- [AI implementation](docs/AI_IMPLEMENTATION.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Development status & known limitations](docs/DEVELOPMENT_STATUS.md)

## Medical safety

MediBox is an information and organisation tool. It does not diagnose, prescribe or change doses. AI output is never treated as verified: every extracted medicine and lab value is reviewed by the user before it is saved. In an emergency, call **999**.

Before launch, the product needs legal review against the Bangladesh laws and regulations on personal data, cybersecurity and health services that are in force at the time, plus clinical review of all health content.
