-- MediBox — 0012: audit logging triggers
-- Records WHO changed WHAT (table, row id, changed column names) — never the medical content itself.

create or replace function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_changed text[];
  v_meta jsonb := '{}';
begin
  if tg_op = 'DELETE' then
    v_id := to_jsonb(old) ->> 'id';
  else
    v_id := to_jsonb(new) ->> 'id';
  end if;
  if v_id is null then
    v_id := coalesce(to_jsonb(new) ->> 'user_id', to_jsonb(old) ->> 'user_id');
  end if;
  if tg_op = 'UPDATE' then
    select array_agg(n.key order by n.key) into v_changed
      from jsonb_each(to_jsonb(new)) n
      join jsonb_each(to_jsonb(old)) o using (key)
     where n.value is distinct from o.value and n.key not in ('updated_at', 'search');
    if v_changed is null then
      return null;
    end if;
    v_meta := jsonb_build_object('changed', v_changed);
    -- status-like columns are safe and useful to record
    if 'status' = any (v_changed) then
      v_meta := v_meta || jsonb_build_object('status', to_jsonb(new) ->> 'status');
    end if;
    if 'moderation_status' = any (v_changed) then
      v_meta := v_meta || jsonb_build_object('moderation_status', to_jsonb(new) ->> 'moderation_status');
    end if;
  end if;
  if tg_table_name = 'user_roles' then
    v_meta := v_meta || jsonb_build_object('role', coalesce(to_jsonb(new) ->> 'role', to_jsonb(old) ->> 'role'));
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), lower(tg_op), tg_table_name, v_id, v_meta);
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array[
    'user_roles', 'profiles', 'hospitals', 'pharmacies', 'pharmacy_inventory', 'medicine_catalog', 'medicine_prices',
    'medicine_interactions', 'health_articles', 'blood_donors', 'blood_requests', 'user_complaints',
    'caregiver_permissions', 'emergency_profiles', 'record_shares', 'medical_records', 'family_members'
  ] loop
    execute format(
      'create trigger %1$s_audit after insert or update or delete on public.%1$I for each row execute function public.audit_row_change()', t);
  end loop;
end $$;
