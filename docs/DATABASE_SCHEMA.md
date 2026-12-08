# Database schema

All objects are created by version-controlled migrations in `supabase/migrations` (applied in filename order). Types for TypeScript are generated from the live schema by `scripts/gen-db-types.mjs`.

| Migration | Contents |
|---|---|
| `…01_extensions_and_types` | `pgcrypto`, `pg_trgm` (schema `extensions`), all enum types, helpers (`set_updated_at`, `try_uuid`, `random_token`, `hash_token`) |
| `…02_profiles_and_roles` | `profiles`, `user_roles`, `has_role/has_any_role/is_staff`, `consents` |
| `…03_family_and_access` | `family_members`, `caregiver_permissions`, **`member_access_level()`** and `can_view/edit/manage_member`, `is_member_owner` |
| `…04_directory` | `medicine_catalog`, `medicine_prices`, `medicine_interactions`, `hospitals`, `pharmacies`, `pharmacy_inventory`, `growth_reference` |
| `…05_medical_records` | `medical_records` (generated `search` tsvector), `record_shares`, `prescriptions`, `prescription_items`, `allergies`, `medical_conditions`, `doctor_visits`, `lab_reports`, `lab_report_results` (+ flag trigger, generated `test_key`) |
| `…06_medications` | `medications`, `medication_schedules`, `medication_logs` (+ member/stock triggers) |
| `…07_community_and_content` | `blood_donors`, `blood_requests` (+ limit trigger), `donor_contact_reveals`, `health_articles` (+ review workflow trigger), `article_bookmarks`, `user_complaints` |
| `…08_tracking_and_platform` | `health_metrics`, `health_goals`, `appointments`, `health_expenses`, `notification_preferences`, `notifications`, `push_tokens`, `emergency_profiles`, `emergency_access_logs`, `ai_usage_logs`, `ai_conversations`, `ai_messages`, `audit_logs`, `handle_new_user` trigger |
| `…09_rls_policies` | RLS on every table, column-level grants (profiles, notifications, emergency_profiles), guards for immutable/staff-only columns |
| `…10_functions` | RPCs (see API docs), `health_timeline` view (`security_invoker`) |
| `…11_storage` | Buckets `medical-records` (private, 10 MB, jpg/png/webp/pdf), `avatars` (private), `article-covers` (public) + policies |
| `…12_audit_triggers` | Generic audit trigger on sensitive tables (records ids + changed column names only) |

## Conventions
- UUID primary keys (`gen_random_uuid()`), `created_at`/`updated_at` with trigger.
- Every member-scoped table has `family_member_id` with an index and four RLS policies: select (≥ viewer), insert/update (≥ editor), delete (≥ manager).
- Child tables (items, results, schedules) check access through their parent.
- `CHECK` constraints for plausible ranges (e.g. BP diastolic < systolic, SpO₂ 50–100), phone format E.164, file types/sizes.
- Deleting a user cascades to all their data; storage objects are removed by the `delete-account` function.

## Entity overview
```
auth.users 1─1 profiles 1─* family_members ─┬─* medical_records ─* record_shares
                                            ├─* prescriptions ─* prescription_items
                                            ├─* medications ─* medication_schedules
                                            │               └─* medication_logs
                                            ├─* allergies / medical_conditions / doctor_visits
                                            ├─* lab_reports ─* lab_report_results
                                            ├─* health_metrics / health_goals / appointments / health_expenses
                                            ├─1 emergency_profiles ─* emergency_access_logs
                                            └─* caregiver_permissions (→ caregiver auth.users)
profiles 1─1 blood_donors; profiles 1─* blood_requests, notifications, ai_conversations ─* ai_messages
medicine_catalog 1─* medicine_prices; pharmacies *─* medicine_catalog (pharmacy_inventory)
```

## Child growth reference data
`growth_reference` holds WHO Child Growth Standards LMS parameters (`indicator`, `sex`, `age_months`, `l`, `m`, `s`). It ships **empty** — import the official WHO tables (weight-for-age etc.) before enabling the growth calculator; the app shows a notice until then.

## Testing
`scripts/test-db.sh` creates a throw-away cluster, loads `supabase/tests/00_supabase_stub.sql` (minimal `auth`/`storage` schemas and roles), applies all migrations and the seed, then runs `supabase/tests/10_rls_and_logic.sql` (76 assertions: isolation between users, caregiver lifecycle, admin lockout from medical data, storage policies, article review workflow, donor privacy, emergency ID, triggers, RPCs).
