# Deployment

## 1. Supabase project
1. Create a project (choose the region per your data-residency decision; Singapore/Mumbai are closest to Bangladesh).
2. Link and push the schema:
   ```bash
   supabase link --project-ref <ref>
   supabase db push              # applies supabase/migrations in order
   ```
   Do **not** run `supabase/seed/seed.sql` in production (demo data only).
3. Auth settings: enable email confirmations; add redirect URLs `medibox://`, `medibox://reset-password` and your admin URL; enable leaked-password protection and MFA for staff; set SMTP (e.g. a Bangladeshi-deliverable provider) for production email.
4. Secrets for Edge Functions:
   ```bash
   supabase secrets set GEMINI_API_KEY=… GEMINI_MODEL=gemini-3.8-flash CRON_SECRET=$(openssl rand -hex 32) \
     EXPO_ACCESS_TOKEN=… ALLOWED_ORIGINS=https://admin.example.com
   supabase functions deploy
   ```
   (`shared-record` and `dispatch-reminders` are configured with `verify_jwt = false` in `supabase/config.toml`.)
5. Schedule reminders every 5 minutes (Dashboard → Integrations → Cron, or SQL with `pg_cron` + `pg_net`):
   ```sql
   select cron.schedule('dispatch-reminders', '*/5 * * * *', $$
     select net.http_post(url := 'https://<ref>.supabase.co/functions/v1/dispatch-reminders',
                          headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>'));
   $$);
   ```
6. Create the first super admin:
   ```sql
   insert into public.user_roles (user_id, role) select id, 'super_admin' from auth.users where email = 'owner@example.com';
   ```
7. Enable Point-in-Time Recovery.

## 2. Reference data (before launch)
- Hospitals/clinics: import from the DGHS facility registry; verify and set `source` and `is_verified`.
- Medicines: import from the DGDA registered-drug list; add prices only from a verified source with an effective date.
- Interactions: import from a licensed or public-domain source reviewed by a pharmacist.
- WHO growth standards: import LMS tables into `growth_reference`.
- Articles: written in Bangla, reviewed by a registered doctor (medical reviewer role).

## 3. Admin panel (Vercel or any Node host)
```bash
cd apps/admin
# env: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, IP_HASH_SALT (random)
pnpm build && pnpm start
```
On Vercel set the root directory to `apps/admin`; the workspace package is transpiled via `transpilePackages`. The public Emergency ID page is served from this app at `/e/<token>` — set the mobile app's `EXPO_PUBLIC_WEB_URL` to this domain.

## 4. Mobile app (EAS)
```bash
cd apps/mobile
npx eas-cli@latest init            # creates the EAS project; put its id in EAS_PROJECT_ID
npx eas-cli@latest build --profile development --platform android   # dev client for local work
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest submit --platform android
```
Env for builds (EAS secrets or `.env`): `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_WEB_URL`, `EAS_PROJECT_ID`. Push notifications need FCM credentials uploaded to EAS (`eas credentials`).

Expo Go is not enough (custom native modules: date picker, notifications config); use a development build.

## 5. Local development
```bash
pnpm install
supabase start && supabase db reset          # migrations + demo seed
supabase functions serve --env-file supabase/functions/.env
pnpm dev:admin
pnpm dev:mobile
```

## 6. Release checklist
- [ ] `pnpm verify` green; Android bundle builds
- [ ] Production seed data verified; no "DEMO" rows
- [ ] Legal/privacy review complete; Bangla + English policies published
- [ ] Staff accounts use MFA; least-privilege roles
- [ ] Cron running; push credentials configured; Sentry/crash reporting added
- [ ] Backups/PITR enabled and a restore tested
