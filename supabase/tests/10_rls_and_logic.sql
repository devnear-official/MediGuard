-- MediBox database test suite: RLS isolation, caregiver flow, emergency ID, article workflow,
-- blood donor privacy, prescription confirmation, inventory sync, storage policies.
-- Runs against the local test cluster (scripts/test-db.sh). Any failure aborts with an error.

\set alice   '''a0000000-0000-4000-8000-000000000001'''
\set bob     '''b0000000-0000-4000-8000-000000000002'''
\set carol   '''c0000000-0000-4000-8000-000000000003'''
\set admin   '''d0000000-0000-4000-8000-000000000004'''
\set review  '''e0000000-0000-4000-8000-000000000005'''
\set content '''f0000000-0000-4000-8000-000000000006'''

create schema if not exists tests;
create or replace function tests.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'TEST FAILED: %', msg; end if;
  raise notice 'ok - %', msg;
end $$;
grant usage on schema tests to anon, authenticated;
grant execute on function tests.ok(boolean, text) to anon, authenticated;
create table tests.vars (k text primary key, v text);
grant all on tests.vars to authenticated, anon;

-- ---------------------------------------------------------------- users (as superuser)
insert into auth.users (id, email, raw_user_meta_data) values
  (:alice, 'alice@example.com', '{"full_name":"Alice Rahman"}'),
  (:bob, 'bob@example.com', '{"full_name":"Bob Hossain","preferred_language":"en"}'),
  (:carol, 'carol@example.com', '{"full_name":"Carol Akter"}'),
  (:admin, 'admin@example.com', '{"full_name":"Admin"}'),
  (:review, 'reviewer@example.com', '{"full_name":"Dr Reviewer"}'),
  (:content, 'content@example.com', '{"full_name":"Content"}');
insert into public.user_roles (user_id, role) values (:admin, 'admin'), (:review, 'medical_reviewer'), (:content, 'content_manager');

select tests.ok((select count(*) from public.profiles) = 6, 'profiles created by trigger');
select tests.ok((select count(*) from public.family_members where relationship = 'self') = 6, 'self member created for each user');
select tests.ok((select preferred_language from public.profiles where id = :bob) = 'en', 'language from metadata');

-- ---------------------------------------------------------------- alice builds her family
set role authenticated;
select set_config('request.jwt.claim.sub', :alice, false);

insert into public.family_members (owner_id, full_name, relationship, date_of_birth, sex, blood_group)
values (:alice, 'Rafi Rahman', 'son', '2018-05-10', 'male', 'B+');
insert into tests.vars select 'child', id::text from public.family_members where full_name = 'Rafi Rahman';

select tests.ok((select count(*) from public.family_members) = 2, 'alice sees self + child');

do $$ begin
  insert into public.family_members (owner_id, full_name, relationship) values ('b0000000-0000-4000-8000-000000000002', 'Hijack', 'son');
  raise exception 'TEST FAILED: inserted member for another owner';
exception when insufficient_privilege then raise notice 'ok - cannot create member for another user';
end $$;

do $$ begin
  insert into public.family_members (owner_id, full_name, relationship) values ('a0000000-0000-4000-8000-000000000001', 'Second me', 'self');
  raise exception 'TEST FAILED: second self';
exception when insufficient_privilege then raise notice 'ok - cannot create a second self profile';
end $$;

insert into public.medical_records (family_member_id, record_type, title, record_date, provider_name)
select v::uuid, 'lab_report', 'CBC report', '2026-11-30', 'Demo Lab' from tests.vars where k = 'child';
insert into public.allergies (family_member_id, allergen, allergen_type, severity)
select v::uuid, 'Paracetamol', 'drug', 'severe' from tests.vars where k = 'child';
insert into public.medical_conditions (family_member_id, name, kind, is_active)
select v::uuid, 'Asthma', 'chronic', true from tests.vars where k = 'child';

-- full text search on records
select tests.ok((select count(*) from public.medical_records where search @@ plainto_tsquery('simple', 'cbc')) = 1, 'record full-text search');

-- profile: may edit name, may NOT change status
update public.profiles set full_name = 'Alice R.' where id = :alice;
select tests.ok((select full_name from public.profiles where id = :alice) = 'Alice R.', 'user can edit own name');
do $$ begin
  update public.profiles set status = 'active' where id = 'a0000000-0000-4000-8000-000000000001';
  raise exception 'TEST FAILED: user changed own status';
exception when insufficient_privilege then raise notice 'ok - status column is not user-writable';
end $$;

do $$ begin
  insert into public.user_roles (user_id, role) values ('a0000000-0000-4000-8000-000000000001', 'super_admin');
  raise exception 'TEST FAILED: self-granted role';
exception when insufficient_privilege then raise notice 'ok - cannot self-grant admin role';
end $$;

-- ---------------------------------------------------------------- medications + inventory
insert into public.medications (family_member_id, name, generic_name, dose_amount, stock_quantity, start_date)
select v::uuid, 'Monas 5', 'montelukast', 1, 10, '2026-12-01' from tests.vars where k = 'child';
insert into tests.vars select 'med', id::text from public.medications where name = 'Monas 5';
insert into public.medication_schedules (medication_id, frequency, times, start_date)
select v::uuid, 'daily', array['21:00'::time], '2026-12-01' from tests.vars where k = 'med';

insert into public.medication_logs (medication_id, family_member_id, scheduled_for, status)
select v::uuid, 'b0000000-0000-4000-8000-000000000002', '2026-12-08T15:00:00Z', 'taken' from tests.vars where k = 'med';
select tests.ok((select family_member_id::text from public.medication_logs limit 1) = (select v from tests.vars where k = 'child'),
                'dose log member is derived from the medication (client value ignored)');
select tests.ok((select stock_quantity from public.medications where name = 'Monas 5') = 9, 'taking a dose decrements stock');
update public.medication_logs set status = 'skipped';
select tests.ok((select stock_quantity from public.medications where name = 'Monas 5') = 10, 'un-taking a dose restores stock');

do $$ begin
  insert into public.medication_logs (medication_id, scheduled_for, status)
  select v::uuid, '2026-12-08T15:00:00Z', 'taken' from tests.vars where k = 'med';
  raise exception 'TEST FAILED: duplicate dose log';
exception when unique_violation then raise notice 'ok - duplicate dose logs are rejected';
end $$;

-- ---------------------------------------------------------------- safety check + catalog
select tests.ok(
  jsonb_array_length((select public.check_medication_safety((select v::uuid from tests.vars where k = 'child'), 'Napa', 'Paracetamol')) -> 'allergy_matches') = 1,
  'allergy warning for paracetamol');
select tests.ok((select count(*) from public.search_medicines('nap')) >= 1, 'medicine search finds Napa');
select tests.ok((select count(*) from public.search_medicines('omeprazol')) >= 1, 'medicine search is typo-tolerant on generic names');

-- ---------------------------------------------------------------- prescription confirmation
insert into public.prescriptions (family_member_id, doctor_name, extraction_status)
select v::uuid, 'Dr. Demo', 'needs_review' from tests.vars where k = 'child';
insert into tests.vars select 'rx', id::text from public.prescriptions limit 1;
select tests.ok(
  jsonb_array_length(public.confirm_prescription((select v::uuid from tests.vars where k = 'rx'), jsonb_build_object(
    'start_date', '2026-12-08',
    'items', jsonb_build_array(
      jsonb_build_object('medicine_name', 'Fexo 120', 'dose_pattern', '0+0+1', 'duration_days', 7, 'create_medication', true, 'times', jsonb_build_array('21:00')),
      jsonb_build_object('medicine_name', 'Saline gargle', 'create_medication', false))
  )) -> 'medication_ids') = 1, 'confirm_prescription creates only the ticked medication');
select tests.ok((select end_date from public.medications where name = 'Fexo 120') = '2026-12-14', 'medication end date from duration');
select tests.ok((select count(*) from public.prescription_items where user_verified) = 2, 'items marked user-verified');
select tests.ok((select extraction_status from public.prescriptions limit 1) = 'confirmed', 'prescription confirmed');

-- ---------------------------------------------------------------- storage
insert into storage.objects (bucket_id, name) select 'medical-records', v || '/file1.pdf' from tests.vars where k = 'child';
select tests.ok((select count(*) from storage.objects) = 1, 'alice can upload to her member folder');

-- ---------------------------------------------------------------- emergency ID
insert into tests.vars select 'etoken', public.rotate_emergency_token(v::uuid) from tests.vars where k = 'child';

-- ---------------------------------------------------------------- caregiver invite
insert into tests.vars
select 'code', public.create_caregiver_invite((select v::uuid from tests.vars where k = 'child'), 'Carol@Example.com', 'viewer', null);

-- ---------------------------------------------------------------- bob: total isolation
select set_config('request.jwt.claim.sub', :bob, false);
select tests.ok((select count(*) from public.family_members) = 1, 'bob sees only his own member');
select tests.ok((select count(*) from public.medical_records) = 0, 'bob cannot see alice records');
select tests.ok((select count(*) from public.medications) = 0, 'bob cannot see alice medications');
select tests.ok((select count(*) from public.allergies) = 0, 'bob cannot see alice allergies');
select tests.ok((select count(*) from storage.objects) = 0, 'bob cannot see alice files');
select tests.ok((select count(*) from public.caregiver_permissions) = 0, 'bob cannot see invites');
do $$ begin
  insert into public.medical_records (family_member_id, record_type, title, record_date)
  select v::uuid, 'other', 'x', '2026-01-01' from tests.vars where k = 'child';
  raise exception 'TEST FAILED: bob wrote into alice member';
exception when insufficient_privilege then raise notice 'ok - bob cannot write alice records';
end $$;
do $$ begin
  insert into storage.objects (bucket_id, name) select 'medical-records', v || '/evil.pdf' from tests.vars where k = 'child';
  raise exception 'TEST FAILED: bob uploaded into alice folder';
exception when insufficient_privilege then raise notice 'ok - bob cannot upload to alice folder';
end $$;
do $$ begin
  perform public.accept_caregiver_invite((select v from tests.vars where k = 'code'));
  raise exception 'TEST FAILED: wrong user accepted invite';
exception when sqlstate 'P0002' then raise notice 'ok - invite is bound to the invited email';
end $$;
do $$ begin
  perform public.get_member_summary((select v::uuid from tests.vars where k = 'child'));
  raise exception 'TEST FAILED: bob read summary';
exception when insufficient_privilege then raise notice 'ok - bob cannot read alice member summary';
end $$;

-- blood donor registration (bob, phone hidden)
insert into public.blood_donors (user_id, blood_group, district, phone, share_phone, approx_latitude, approx_longitude)
values (:bob, 'O-', 'Dhaka', '+8801712345678', false, 23.75, 90.39);
do $$ begin
  update public.blood_donors set moderation_status = 'approved', is_available = true where user_id = 'b0000000-0000-4000-8000-000000000002';
  update public.blood_donors set moderation_status = 'suspended' where user_id = 'b0000000-0000-4000-8000-000000000002';
  raise exception 'TEST FAILED: donor changed moderation';
exception when insufficient_privilege then raise notice 'ok - donors cannot change their moderation status';
end $$;

-- ---------------------------------------------------------------- carol: caregiver
select set_config('request.jwt.claim.sub', :carol, false);
select tests.ok((select count(*) from public.medical_records) = 0, 'carol sees nothing before accepting');
select tests.ok(public.accept_caregiver_invite(lower((select v from tests.vars where k = 'code')))::text = (select v from tests.vars where k = 'child'),
                'carol accepts invite (case-insensitive code)');
select tests.ok((select count(*) from public.medical_records) = 1, 'viewer caregiver can see records');
select tests.ok((select count(*) from public.allergies) = 1, 'viewer caregiver can see allergies');
select tests.ok((select count(*) from storage.objects) = 1, 'viewer caregiver can see files');
do $$ begin
  insert into public.medical_records (family_member_id, record_type, title, record_date)
  select v::uuid, 'other', 'x', '2026-01-01' from tests.vars where k = 'child';
  raise exception 'TEST FAILED: viewer wrote a record';
exception when insufficient_privilege then raise notice 'ok - viewer caregiver cannot write';
end $$;
do $$ begin
  perform public.rotate_emergency_token((select v::uuid from tests.vars where k = 'child'));
  raise exception 'TEST FAILED: caregiver rotated token';
exception when insufficient_privilege then raise notice 'ok - only the owner manages the emergency ID';
end $$;

-- alice sees the caregiver and a notification, then revokes
select set_config('request.jwt.claim.sub', :alice, false);
select tests.ok((select count(*) from public.notifications where type = 'caregiver_alert') = 1, 'owner notified when caregiver joins');
select public.revoke_caregiver((select id from public.caregiver_permissions limit 1));
select set_config('request.jwt.claim.sub', :carol, false);
select tests.ok((select count(*) from public.medical_records) = 0, 'revoked caregiver loses access immediately');

-- ---------------------------------------------------------------- admin: no medical data
select set_config('request.jwt.claim.sub', :admin, false);
select tests.ok((select count(*) from public.medical_records) = 0, 'admin cannot read medical records');
select tests.ok((select count(*) from public.medications) = 0, 'admin cannot read medications');
select tests.ok((select count(*) from storage.objects where bucket_id = 'medical-records') = 0, 'admin cannot read medical files');
select tests.ok((select count(*) from public.profiles) = 6, 'admin can list profiles');
select tests.ok((select (public.admin_dashboard_stats() ->> 'users_total')::int) = 6, 'admin dashboard stats');
select tests.ok((select count(*) from public.admin_list_users('alice')) = 1, 'admin user search');
select public.admin_set_user_status(:carol, 'suspended', 'test');
select tests.ok((select count(*) from public.audit_logs where action = 'user.set_status') = 1, 'status change is audited');
select tests.ok((select count(*) from public.audit_logs where entity_type = 'medical_records') >= 1, 'record changes are audited');
select tests.ok((select bool_and(metadata::text not like '%CBC%') from public.audit_logs), 'audit log never contains medical content');

-- ---------------------------------------------------------------- article review workflow
select set_config('request.jwt.claim.sub', :content, false);
do $$ begin
  insert into public.health_articles (slug, category, title_bn, body_bn, status) values ('dengue-basics', 'infectious', 'ডেঙ্গু', 'বিস্তারিত', 'published');
  raise exception 'TEST FAILED: content manager self-published';
exception when insufficient_privilege then raise notice 'ok - content manager cannot publish without review';
end $$;
insert into public.health_articles (slug, category, title_bn, body_bn, status) values ('dengue-basics', 'infectious', 'ডেঙ্গু', 'বিস্তারিত', 'in_review');
select set_config('request.jwt.claim.sub', :review, false);
update public.health_articles set status = 'published' where slug = 'dengue-basics';
select tests.ok((select reviewed_by::text from public.health_articles where slug = 'dengue-basics') = 'e0000000-0000-4000-8000-000000000005', 'reviewer recorded');
select set_config('request.jwt.claim.sub', :content, false);
update public.health_articles set body_bn = 'সম্পাদিত' where slug = 'dengue-basics';
select tests.ok((select status from public.health_articles where slug = 'dengue-basics') = 'in_review', 'editing a published article sends it back to review');

-- ---------------------------------------------------------------- blood donor discovery (alice)
select set_config('request.jwt.claim.sub', :alice, false);
select tests.ok((select count(*) from public.blood_donors) = 0, 'donor rows (with phones) are not directly readable');
select tests.ok((select count(*) from public.search_blood_donors('O-', 'dhaka')) = 1, 'donor discoverable by group + district');
select tests.ok((select count(*) from public.search_blood_donors('A+', null, 23.7, 90.4, true)) = 1, 'O- donor matches A+ recipient when compatible search is on');
select tests.ok((select count(*) from public.search_blood_donors('A+', null)) = 0, 'exact-group search excludes other groups');
select tests.ok((public.reveal_donor_contact((select donor_id from public.search_blood_donors('O-')))) ->> 'phone' is null,
                'phone hidden when donor did not opt in');

-- ---------------------------------------------------------------- emergency ID (anon)
reset role;
update public.emergency_profiles set is_enabled = false;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
select tests.ok(public.get_emergency_profile((select v from tests.vars where k = 'etoken')) is null, 'disabled emergency ID returns nothing');
reset role;
update public.emergency_profiles set is_enabled = true, emergency_contacts = '[{"name":"Alice","phone":"+8801711111111"}]';
set role anon;
select tests.ok(public.get_emergency_profile((select v from tests.vars where k = 'etoken')) ->> 'blood_group' = 'B+', 'anon can read enabled emergency ID');
select tests.ok(jsonb_array_length(public.get_emergency_profile((select v from tests.vars where k = 'etoken')) -> 'allergies') = 1, 'emergency ID shows allergies');
select tests.ok(public.get_emergency_profile((select v from tests.vars where k = 'etoken')) -> 'medications' is null, 'medications hidden by default');
select tests.ok(public.get_emergency_profile('not-a-real-token-but-long-enough-000000000') is null, 'wrong token returns nothing');
select tests.ok((select count(*) from public.medical_records) = 0, 'anon cannot read records');
select tests.ok((select count(*) from public.hospitals) >= 1, 'anon can read the hospital directory');
select tests.ok((select count(*) from public.health_articles) = 0, 'anon cannot read unpublished articles');
reset role;
select tests.ok((select count(*) from public.emergency_access_logs) = 3, 'every successful emergency ID view is logged');

-- ---------------------------------------------------------------- directory search
set role authenticated;
select set_config('request.jwt.claim.sub', :alice, false);
select tests.ok((select count(*) from public.nearby_hospitals(23.73, 90.40, 5)) = 2, 'nearby hospitals within 5 km');
select tests.ok((select count(*) from public.nearby_hospitals(22.35, 91.78, 5)) = 0, 'no hospitals near Chattogram in demo data');
select tests.ok((select count(*) from public.nearby_pharmacies(23.73, 90.40, 5)) = 1, 'nearby pharmacies');

-- ---------------------------------------------------------------- lab flags
insert into public.lab_reports (family_member_id, report_date, confirmed_at)
select v::uuid, '2026-11-30', now() from tests.vars where k = 'child';
insert into public.lab_report_results (lab_report_id, test_name, value_numeric, unit, ref_low, ref_high)
select id, 'Haemoglobin (Hb)', 9.1, 'g/dL', 11.5, 15.5 from public.lab_reports limit 1;
select tests.ok((select flag from public.lab_report_results limit 1) = 'low', 'lab flag computed server-side');
select tests.ok((select test_key from public.lab_report_results limit 1) = 'haemoglobin', 'test key normalised for trends');
select tests.ok((select count(*) from public.lab_trend((select v::uuid from tests.vars where k = 'child'), 'haemoglobin')) = 1, 'lab trend');
select tests.ok(jsonb_array_length(public.get_member_summary((select v::uuid from tests.vars where k = 'child')) -> 'abnormal_results') = 1,
                'member summary includes abnormal result');
select tests.ok((select count(*) from public.health_timeline) >= 4, 'timeline aggregates events');

reset role;
\echo 'all database tests passed'
