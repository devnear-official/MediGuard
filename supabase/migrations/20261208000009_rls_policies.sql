-- MediBox — 0009: Row Level Security
-- Principle: deny by default. Every table has RLS enabled. Private medical data is only
-- reachable through member_access_level(); admin roles get NO access to it.

-- Enable RLS on every table in public.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ================================================================ profiles & roles
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = auth.uid() or public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Users may only change these columns on their own profile (status is staff-only, via RPC).
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, preferred_language, timezone, avatar_path, onboarding_completed)
  on public.profiles to authenticated;
revoke insert, delete on public.profiles from authenticated, anon;

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_role('super_admin'));
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (public.has_role('super_admin'));
create policy user_roles_delete on public.user_roles for delete to authenticated
  using (public.has_role('super_admin') and user_id <> auth.uid());

create policy consents_own on public.consents for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ================================================================ family & caregivers
create policy family_members_select on public.family_members for select to authenticated
  using (public.can_view_member(id));
create policy family_members_insert on public.family_members for insert to authenticated
  with check (owner_id = auth.uid() and relationship <> 'self' and (linked_user_id is null));
create policy family_members_update on public.family_members for update to authenticated
  using (public.is_member_owner(id)) with check (public.is_member_owner(id));
create policy family_members_delete on public.family_members for delete to authenticated
  using (owner_id = auth.uid() and relationship <> 'self');

-- owner_id / linked_user_id are immutable from the client.
create or replace function public.family_members_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and (new.owner_id is distinct from old.owner_id or new.linked_user_id is distinct from old.linked_user_id
       or new.relationship is distinct from old.relationship and (old.relationship = 'self' or new.relationship = 'self')) then
    raise exception 'owner, linked account and self relationship cannot be changed' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger family_members_guard_trg before update on public.family_members
  for each row execute function public.family_members_guard();

create policy caregiver_select on public.caregiver_permissions for select to authenticated
  using (public.is_member_owner(family_member_id) or caregiver_user_id = auth.uid());
create policy caregiver_update_owner on public.caregiver_permissions for update to authenticated
  using (public.is_member_owner(family_member_id)) with check (public.is_member_owner(family_member_id));
create policy caregiver_delete on public.caregiver_permissions for delete to authenticated
  using (public.is_member_owner(family_member_id) or caregiver_user_id = auth.uid());
-- Inserts only through create_caregiver_invite() (generates the code server-side).

-- ================================================================ member-scoped tables
do $$
declare t text;
begin
  foreach t in array array[
    'medical_records', 'prescriptions', 'allergies', 'medical_conditions', 'doctor_visits',
    'lab_reports', 'medications', 'health_metrics', 'health_goals', 'appointments', 'health_expenses'
  ] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated using (public.can_view_member(family_member_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated with check (public.can_edit_member(family_member_id))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated using (public.can_edit_member(family_member_id)) with check (public.can_edit_member(family_member_id))', t);
    execute format('create policy %1$s_delete on public.%1$I for delete to authenticated using (public.can_manage_member(family_member_id))', t);
  end loop;
end $$;

-- Dose logs: the trigger derives family_member_id from the medication, so the policy checks the medication.
create policy medication_logs_select on public.medication_logs for select to authenticated
  using (public.can_view_member(family_member_id));
create policy medication_logs_insert on public.medication_logs for insert to authenticated
  with check (public.can_edit_member((select m.family_member_id from public.medications m where m.id = medication_id)));
create policy medication_logs_update on public.medication_logs for update to authenticated
  using (public.can_edit_member(family_member_id))
  with check (public.can_edit_member((select m.family_member_id from public.medications m where m.id = medication_id)));
create policy medication_logs_delete on public.medication_logs for delete to authenticated
  using (public.can_edit_member(family_member_id));

-- Child tables inherit access from their parent.
create policy prescription_items_select on public.prescription_items for select to authenticated
  using (public.can_view_member((select p.family_member_id from public.prescriptions p where p.id = prescription_id)));
create policy prescription_items_write on public.prescription_items for all to authenticated
  using (public.can_edit_member((select p.family_member_id from public.prescriptions p where p.id = prescription_id)))
  with check (public.can_edit_member((select p.family_member_id from public.prescriptions p where p.id = prescription_id)));

create policy lab_results_select on public.lab_report_results for select to authenticated
  using (public.can_view_member((select r.family_member_id from public.lab_reports r where r.id = lab_report_id)));
create policy lab_results_write on public.lab_report_results for all to authenticated
  using (public.can_edit_member((select r.family_member_id from public.lab_reports r where r.id = lab_report_id)))
  with check (public.can_edit_member((select r.family_member_id from public.lab_reports r where r.id = lab_report_id)));

create policy medication_schedules_select on public.medication_schedules for select to authenticated
  using (public.can_view_member((select m.family_member_id from public.medications m where m.id = medication_id)));
create policy medication_schedules_write on public.medication_schedules for all to authenticated
  using (public.can_edit_member((select m.family_member_id from public.medications m where m.id = medication_id)))
  with check (public.can_edit_member((select m.family_member_id from public.medications m where m.id = medication_id)));

-- Share links: only the member's owner can see/revoke. Created through create_record_share().
create policy record_shares_select on public.record_shares for select to authenticated
  using (public.is_member_owner((select r.family_member_id from public.medical_records r where r.id = record_id)));
create policy record_shares_update on public.record_shares for update to authenticated
  using (public.is_member_owner((select r.family_member_id from public.medical_records r where r.id = record_id)))
  with check (public.is_member_owner((select r.family_member_id from public.medical_records r where r.id = record_id)));

-- Emergency profile: visible to anyone with access, changed only by the owner.
create policy emergency_profiles_select on public.emergency_profiles for select to authenticated
  using (public.can_view_member(family_member_id));
create policy emergency_profiles_write on public.emergency_profiles for all to authenticated
  using (public.is_member_owner(family_member_id)) with check (public.is_member_owner(family_member_id));
-- token_hash is generated server-side only (rotate_emergency_token()).
revoke insert, update on public.emergency_profiles from authenticated, anon;
grant insert (family_member_id, is_enabled, show_blood_group, show_allergies, show_conditions, show_medications, emergency_contacts, additional_notes)
  on public.emergency_profiles to authenticated;
grant update (is_enabled, show_blood_group, show_allergies, show_conditions, show_medications, emergency_contacts, additional_notes)
  on public.emergency_profiles to authenticated;
create policy emergency_access_logs_select on public.emergency_access_logs for select to authenticated
  using (public.is_member_owner((select e.family_member_id from public.emergency_profiles e where e.id = emergency_profile_id)));

-- ================================================================ directory (public read)
create policy medicine_catalog_read on public.medicine_catalog for select to anon, authenticated
  using (is_active or public.has_any_role(array['super_admin', 'admin', 'medical_reviewer']::public.app_role[]));
create policy medicine_catalog_write on public.medicine_catalog for all to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'medical_reviewer']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'medical_reviewer']::public.app_role[]));

create policy medicine_prices_read on public.medicine_prices for select to anon, authenticated using (true);
create policy medicine_prices_write on public.medicine_prices for all to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'medical_reviewer']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'medical_reviewer']::public.app_role[]));

create policy medicine_interactions_read on public.medicine_interactions for select to anon, authenticated using (true);
create policy medicine_interactions_write on public.medicine_interactions for all to authenticated
  using (public.has_any_role(array['super_admin', 'medical_reviewer']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'medical_reviewer']::public.app_role[]));

create policy hospitals_read on public.hospitals for select to anon, authenticated
  using (is_active or public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
create policy hospitals_write on public.hospitals for all to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));

create policy pharmacies_read on public.pharmacies for select to anon, authenticated
  using (is_active or public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
create policy pharmacies_write on public.pharmacies for all to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));

create policy pharmacy_inventory_read on public.pharmacy_inventory for select to anon, authenticated using (true);
create policy pharmacy_inventory_write on public.pharmacy_inventory for all to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));

create policy growth_reference_read on public.growth_reference for select to anon, authenticated using (true);
create policy growth_reference_write on public.growth_reference for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

-- ================================================================ blood donor network
-- Donor rows (with phone numbers) are never directly readable by other users;
-- discovery goes through search_blood_donors() which omits contact details.
create policy blood_donors_own on public.blood_donors for select to authenticated
  using (user_id = auth.uid() or public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy blood_donors_insert on public.blood_donors for insert to authenticated
  with check (user_id = auth.uid() and moderation_status = 'approved');
create policy blood_donors_update_own on public.blood_donors for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy blood_donors_update_staff on public.blood_donors for update to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy blood_donors_delete_own on public.blood_donors for delete to authenticated
  using (user_id = auth.uid());

create or replace function public.blood_donors_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.moderation_status is distinct from old.moderation_status
     and not public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]) then
    raise exception 'moderation status is staff-only' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger blood_donors_guard_trg before update on public.blood_donors
  for each row execute function public.blood_donors_guard();

create policy blood_requests_select on public.blood_requests for select to authenticated
  using ((moderation_status = 'approved' and status = 'open')
         or requester_id = auth.uid()
         or public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy blood_requests_insert on public.blood_requests for insert to authenticated
  with check (requester_id = auth.uid() and moderation_status = 'approved' and status = 'open');
create policy blood_requests_update_own on public.blood_requests for update to authenticated
  using (requester_id = auth.uid()) with check (requester_id = auth.uid());
create policy blood_requests_update_staff on public.blood_requests for update to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy blood_requests_delete_own on public.blood_requests for delete to authenticated
  using (requester_id = auth.uid());

create or replace function public.blood_requests_guard()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null and new.moderation_status is distinct from old.moderation_status
     and not public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]) then
    raise exception 'moderation status is staff-only' using errcode = '42501';
  end if;
  return new;
end; $$;
create trigger blood_requests_guard_trg before update on public.blood_requests
  for each row execute function public.blood_requests_guard();

create policy donor_reveals_select on public.donor_contact_reveals for select to authenticated
  using (revealed_to = auth.uid()
         or exists (select 1 from public.blood_donors d where d.id = donor_id and d.user_id = auth.uid()));

-- ================================================================ content
create policy articles_read_published on public.health_articles for select to anon, authenticated
  using (status = 'published'
         or public.has_any_role(array['super_admin', 'admin', 'content_manager', 'medical_reviewer']::public.app_role[]));
create policy articles_insert on public.health_articles for insert to authenticated
  with check (public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
create policy articles_update on public.health_articles for update to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'content_manager', 'medical_reviewer']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'content_manager', 'medical_reviewer']::public.app_role[]));
create policy articles_delete on public.health_articles for delete to authenticated
  using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy bookmarks_own on public.article_bookmarks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy complaints_select on public.user_complaints for select to authenticated
  using (user_id = auth.uid() or public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));
create policy complaints_insert on public.user_complaints for insert to authenticated
  with check (user_id = auth.uid() and status = 'open' and assigned_to is null);
create policy complaints_update_staff on public.user_complaints for update to authenticated
  using (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]))
  with check (public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]));

-- ================================================================ notifications
create policy notifications_own_select on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_own_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());
revoke update on public.notifications from authenticated, anon;
grant update (read_at) on public.notifications to authenticated;

create policy notification_prefs_own on public.notification_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy push_tokens_own on public.push_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ================================================================ AI & audit
create policy ai_usage_select on public.ai_usage_logs for select to authenticated
  using (user_id = auth.uid() or public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

create policy ai_conversations_own on public.ai_conversations for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and (family_member_id is null or public.can_view_member(family_member_id)));
create policy ai_messages_select on public.ai_messages for select to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()));

create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_any_role(array['super_admin', 'admin']::public.app_role[]));

-- Anonymous users never write anything directly.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon', t.tablename);
  end loop;
end $$;
