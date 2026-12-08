# API documentation

Clients use the Supabase JS client with the **anon key** and the user's JWT. Three surfaces:

1. **Tables via PostgREST** — CRUD subject to RLS (see `DATABASE_SCHEMA.md`).
2. **RPCs** — Postgres functions called with `supabase.rpc(name, args)`.
3. **Edge Functions** — `POST {SUPABASE_URL}/functions/v1/{name}` with `Authorization: Bearer <user JWT>`.

Errors from Edge Functions are JSON `{ "error": "<code>", "message"?: string }` with an HTTP status. Codes: `unauthorized` 401, `forbidden` 403, `account_suspended` 403, `not_found`/`record_not_found` 404, `invalid_json`/`invalid_request` 400, `payload_too_large` 413, `not_confirmed` 409, `rate_limited` 429, `ai_unavailable` 502, `not_configured` 503, `internal_error` 500.

## RPCs
| Function | Who | Purpose |
|---|---|---|
| `member_access_level(p_member)` → int | any user | 0 none, 1 viewer, 2 editor, 3 manager, 4 owner |
| `create_caregiver_invite(p_member, p_email, p_level, p_expires_at?)` → code | owner | Creates a pending invite; returns a 10-char code (stored hashed) |
| `accept_caregiver_invite(p_code)` → member id | invitee | Only works for the invited email; notifies owner |
| `revoke_caregiver(p_permission)` | owner or caregiver | Ends access immediately |
| `create_record_share(p_record, p_hours=24, p_max_access=20)` → token | owner | 1–720 h links; token returned once, stored hashed |
| `rotate_emergency_token(p_member)` → token | owner | Creates/rotates the QR token (old QR stops working) |
| `get_emergency_profile(p_token, p_user_agent?, p_ip_hash?)` → json | **anon** | Owner-selected fields only; logs view; notifies owner; 60 views/h cap |
| `confirm_prescription(p_prescription, p_payload)` → json | editor | Writes verified items; creates medications + schedules for items with `create_medication: true` |
| `search_medicines(p_query, p_limit=20)` | any | Prefix + trigram search; latest **verified** price |
| `check_medication_safety(p_member, p_name, p_generic?)` → json | viewer | Drug-allergy matches and known interactions with active medicines |
| `nearby_hospitals(p_lat, p_lng, p_radius_km=10, p_type?, p_query?, p_limit=30)` | anon/any | Distance-sorted |
| `nearby_pharmacies(p_lat, p_lng, p_radius_km=5, p_catalog_id?, p_open_24_7=false, p_limit=30)` | anon/any | Optional in-stock filter |
| `search_blood_donors(p_group, p_district?, p_lat?, p_lng?, p_include_compatible=false, p_limit=30)` | signed-in | No contact details; distance rounded to km |
| `reveal_donor_contact(p_donor, p_request?)` → `{phone, donor_notified}` | signed-in | Phone only if donor opted in; 10/day; logged |
| `get_member_summary(p_member)` → json | viewer | Profile, allergies, conditions, active meds, visits, confirmed abnormal results, latest metrics |
| `lab_trend(p_member, p_test_key)` | viewer | Confirmed values over time |
| `monthly_expenses(p_member?, p_months=6)` | viewer | Totals by month and category |
| `mark_all_notifications_read()` | user | |
| `admin_dashboard_stats()` → json | super_admin, admin | Aggregates only |
| `admin_list_users(p_search?, p_limit, p_offset)` | super_admin, admin, support_staff | Email/name/phone/status/roles |
| `admin_set_user_status(p_user, p_status, p_reason?)` | super_admin, admin | Audited; admins cannot suspend super admins |
| `resolve_record_share(p_token)` | service role | Used by `shared-record` |
| `ai_calls_last_hour(p_user, p_feature)` | service role | Rate limiting |

View: `health_timeline` (security invoker) — `family_member_id, kind, ref_id, occurred_at, title, subtitle`.

## Edge Functions
| Name | Method & body | Response |
|---|---|---|
| `prescription-scan` | `POST {medical_record_id}` | `{status:"needs_review", prescription_id, extraction}`; 422 `{status:"not_a_prescription"}` |
| `lab-report-analyze` | `POST {medical_record_id}` | `{status:"needs_review", lab_report_id, count}`; 422 if not a lab report |
| `lab-report-explain` | `POST {lab_report_id}` (must be confirmed) | `{explanation, ai_generated:true}` |
| `health-assistant` | `POST {conversation_id?, family_member_id?, message, language, share_records}` | `{conversation_id, message:{answer, urgent, out_of_scope, sources, used_records}, disclaimer, context_used}` |
| `medical-summary` | `POST {family_member_id, use_ai?}` | `{data, ai, ai_error, generated_at}` (data always present) |
| `shared-record` | `GET ?t=<token>[&format=json]` — **no JWT** | 302 to a 5-minute signed URL, or JSON |
| `export-data` | `GET` | JSON export of everything the user owns + 1-hour file links (3/hour) |
| `delete-account` | `POST {confirm:"DELETE"}` | `{deleted:true}` |
| `dispatch-reminders` | `POST` with `Authorization: Bearer $CRON_SECRET` — **no JWT** | `{created, sent, deferred}` |

AI rate limits per user per hour: OCR/explain/summary 20, assistant 60.
