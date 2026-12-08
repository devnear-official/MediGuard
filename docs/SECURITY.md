# Security & privacy

Health data is treated as sensitive personal data. Controls below are implemented in code and, where marked ✅, covered by automated tests.

## Access control
- ✅ **RLS on every table.** Deny by default; private data reachable only through `member_access_level()`.
- ✅ **Users are isolated** from each other (records, medications, allergies, files, invites).
- ✅ **Caregivers** get exactly their level; viewers can't write; access ends instantly on revoke or expiry; invites are bound to the invited email and stored as SHA-256 hashes.
- ✅ **Staff roles grant no access to medical records or files.** Staff see aggregates, account details and moderation data only.
- ✅ **Roles live in `user_roles`**, writable only by super admins (cannot self-grant, cannot remove own role).
- ✅ **Column-level grants** stop users changing `profiles.status`, notification content, or emergency token hashes; triggers stop non-staff changing moderation status, owner/linked account, or "self" relationship.
- ✅ **Article review workflow** enforced by trigger: content managers cannot approve/publish; editing a published article sends it back to review.
- Admin UI hides pages by role, but every action is re-checked by the database.

## Secrets
- No service-role key in the mobile app or admin panel. Only `EXPO_PUBLIC_*` / `NEXT_PUBLIC_*` URL and anon key are bundled.
- Gemini key, cron secret and Expo access token are Supabase Edge Function secrets.
- `.env*` files are git-ignored; `.env.example` files document variables.

## Storage & files
- ✅ `medical-records` bucket is **private**; storage policies check the member in the first path segment.
- Files are only served through **short-lived signed URLs** (5–10 min in app; share links resolve to 5-minute URLs).
- Upload limits: 10 MB, JPG/PNG/WEBP/PDF (bucket + table constraints). Images are re-encoded on device (strips EXIF/GPS).
- Share links: hashed tokens, ≤ 30 days, access cap, revocable, every access audited.

## Sessions & device
- Supabase Auth with PKCE; refresh tokens rotate; tokens refresh only while the app is in the foreground.
- Session stored AES-256 encrypted with a key in Android Keystore / iOS Keychain (`LargeSecureStore`).
- Sign-out clears the query cache, offline wallet and scheduled reminders (shared phones are common).
- Lock-screen reminders show only medicine name and member — no conditions.
- Suspended accounts are signed out and blocked server-side in Edge Functions.

## Emergency ID
- ✅ Public RPC returns only owner-selected fields; disabled/rotated tokens return nothing; every view logged (hashed IP) and the owner notified; 60 views/hour cap; pages are `noindex` and `no-store`.

## Blood donor privacy
- ✅ Donor rows (with phone numbers) are not readable by other users. Search returns district/upazila and distance rounded to whole km; stored coordinates are rounded to ~1 km.
- ✅ Phone revealed only if the donor opted in; otherwise the donor is notified. 10 reveals/day per user, each logged. Max 3 open blood requests per user. Reporting + moderation.

## AI
- Calls are server-side only, made **as the user** (cannot read others' data). Records are sent to the model only when the user opts in per conversation; names are removed from summary/explanation prompts.
- Output is schema-validated; OCR results are stored as unverified and require confirmation.
- Usage logs store feature/status/tokens/latency — never prompts or content.

## Audit
- ✅ Triggers log changes to roles, profiles, directories, catalogue, articles, donors, requests, complaints, caregivers, emergency profiles, shares, records and members — ids and changed column names only, ✅ never medical content.

## Transport & web
- HTTPS everywhere (Supabase); admin sends HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer and permissions policies; Edge Functions have origin-allow-listed CORS for browsers.

## Data rights
- Export (`export-data`), deletion (`delete-account`, removes files then the auth user → cascades), consent records (`consents`).

## Backup & recovery
- Enable Supabase Point-in-Time Recovery on the production project; storage buckets are included in Supabase backups on paid plans. Test restores quarterly into a staging project.

## Before launch (not code)
- Legal review against applicable Bangladesh law and any personal-data protection rules in force; privacy policy and terms in Bangla and English.
- Data residency decision (Supabase region) and DPA with Supabase and Google.
- Penetration test; incident-response plan; staff MFA (enable in Supabase Auth); rotate secrets.
