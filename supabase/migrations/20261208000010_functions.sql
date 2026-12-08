-- MediBox — 0010: RPC functions (the app's server-side API inside Postgres)
-- Functions are SECURITY INVOKER (RLS applies) unless they must reveal or write data
-- across ownership boundaries; those are SECURITY DEFINER and check auth.uid() themselves.

-- ---------------------------------------------------------------- audit helper
create or replace function public.log_audit(p_action text, p_entity_type text, p_entity_id text, p_metadata jsonb default '{}')
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_metadata, '{}'))
$$;
revoke execute on function public.log_audit(text, text, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------- caregivers
create or replace function public.create_caregiver_invite(
  p_member uuid, p_email text, p_level public.caregiver_access_level default 'viewer', p_expires_at timestamptz default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(public.random_token(5));
  v_email text := lower(trim(p_email));
begin
  if auth.uid() is null or not public.is_member_owner(p_member) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if v_email = (select lower(email) from auth.users where id = auth.uid()) then
    raise exception 'cannot invite yourself' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'expiry must be in the future' using errcode = '22023';
  end if;
  if (select count(*) from public.caregiver_permissions where family_member_id = p_member and status in ('pending', 'accepted')) >= 10 then
    raise exception 'too many caregivers' using errcode = 'P0001';
  end if;
  insert into public.caregiver_permissions (family_member_id, invite_email, invite_code_hash, access_level, granted_by, expires_at)
  values (p_member, v_email, public.hash_token(v_code), p_level, auth.uid(), p_expires_at);
  perform public.log_audit('caregiver.invite', 'family_member', p_member::text, jsonb_build_object('level', p_level));
  return v_code;
end;
$$;

create or replace function public.accept_caregiver_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.caregiver_permissions;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  select * into v_row from public.caregiver_permissions
   where invite_code_hash = public.hash_token(upper(trim(p_code))) and status = 'pending'
   for update;
  if v_row.id is null or v_row.invite_email <> v_email then
    raise exception 'invalid or expired invite' using errcode = 'P0002';
  end if;
  if v_row.expires_at is not null and v_row.expires_at <= now() then
    raise exception 'invalid or expired invite' using errcode = 'P0002';
  end if;
  update public.caregiver_permissions
     set caregiver_user_id = auth.uid(), status = 'accepted', accepted_at = now(), invite_code_hash = null
   where id = v_row.id;
  insert into public.notifications (user_id, family_member_id, type, title, body, dedupe_key)
  values (v_row.granted_by, v_row.family_member_id, 'caregiver_alert', 'Caregiver joined',
          'A caregiver accepted your invitation.', 'caregiver-accepted:' || v_row.id)
  on conflict do nothing;
  perform public.log_audit('caregiver.accept', 'family_member', v_row.family_member_id::text, '{}');
  return v_row.family_member_id;
end;
$$;

create or replace function public.revoke_caregiver(p_permission uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_member uuid;
begin
  select family_member_id into v_member from public.caregiver_permissions where id = p_permission;
  if v_member is null or not (public.is_member_owner(v_member)
       or exists (select 1 from public.caregiver_permissions where id = p_permission and caregiver_user_id = auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.caregiver_permissions set status = 'revoked', revoked_at = now(), invite_code_hash = null where id = p_permission;
  perform public.log_audit('caregiver.revoke', 'family_member', v_member::text, '{}');
end;
$$;

-- ---------------------------------------------------------------- record sharing
create or replace function public.create_record_share(p_record uuid, p_hours int default 24, p_max_access int default 20)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_token text := public.random_token(24);
begin
  select family_member_id into v_member from public.medical_records where id = p_record;
  if v_member is null or not public.is_member_owner(v_member) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_hours not between 1 and 720 or p_max_access not between 1 and 1000 then
    raise exception 'invalid share settings' using errcode = '22023';
  end if;
  insert into public.record_shares (record_id, token_hash, expires_at, max_access, created_by)
  values (p_record, public.hash_token(v_token), now() + make_interval(hours => p_hours), p_max_access, auth.uid());
  perform public.log_audit('record.share', 'medical_record', p_record::text, jsonb_build_object('hours', p_hours));
  return v_token;
end;
$$;

-- Called only by the `shared-record` Edge Function (service role), which then signs a short-lived URL.
create or replace function public.resolve_record_share(p_token text)
returns table (record_id uuid, title text, record_date date, storage_path text, mime_type text)
language plpgsql
security definer
set search_path = public
as $$
declare v_share public.record_shares;
begin
  select * into v_share from public.record_shares where token_hash = public.hash_token(p_token) for update;
  if v_share.id is null or v_share.revoked_at is not null or v_share.expires_at <= now()
     or v_share.access_count >= v_share.max_access then
    return;
  end if;
  update public.record_shares set access_count = access_count + 1 where id = v_share.id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id) values (null, 'record.share_access', 'medical_record', v_share.record_id::text);
  return query
    select r.id, r.title, r.record_date, r.storage_path, r.mime_type from public.medical_records r where r.id = v_share.record_id;
end;
$$;
revoke execute on function public.resolve_record_share(text) from public, anon, authenticated;

-- ---------------------------------------------------------------- emergency medical ID
create or replace function public.rotate_emergency_token(p_member uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_token text := public.random_token(24);
begin
  if auth.uid() is null or not public.is_member_owner(p_member) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.emergency_profiles (family_member_id, token_hash, token_rotated_at)
  values (p_member, public.hash_token(v_token), now())
  on conflict (family_member_id) do update set token_hash = excluded.token_hash, token_rotated_at = now();
  perform public.log_audit('emergency.rotate_token', 'family_member', p_member::text, '{}');
  return v_token;
end;
$$;

-- Public (anon) endpoint behind the QR code. Returns only fields the owner chose to show.
create or replace function public.get_emergency_profile(p_token text, p_user_agent text default null, p_ip_hash text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ep public.emergency_profiles;
  v_m public.family_members;
  v_recent int;
begin
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  select * into v_ep from public.emergency_profiles where token_hash = public.hash_token(p_token);
  if v_ep.id is null or not v_ep.is_enabled then
    return null;
  end if;
  -- Basic abuse protection: at most 60 views per profile per hour.
  select count(*) into v_recent from public.emergency_access_logs
   where emergency_profile_id = v_ep.id and accessed_at > now() - interval '1 hour';
  if v_recent >= 60 then
    raise exception 'rate limited' using errcode = 'P0001';
  end if;
  select * into v_m from public.family_members where id = v_ep.family_member_id;
  insert into public.emergency_access_logs (emergency_profile_id, user_agent, ip_hash)
  values (v_ep.id, left(p_user_agent, 300), left(p_ip_hash, 128));
  insert into public.notifications (user_id, family_member_id, type, title, body, dedupe_key)
  values (v_m.owner_id, v_m.id, 'system', 'Emergency ID viewed',
          'Someone opened the emergency medical ID for ' || v_m.full_name || '.',
          'emergency-view:' || v_ep.id || ':' || to_char(now(), 'YYYYMMDDHH24'))
  on conflict do nothing;

  return jsonb_strip_nulls(jsonb_build_object(
    'name', v_m.full_name,
    'age', case when v_m.date_of_birth is not null then extract(year from age(v_m.date_of_birth))::int end,
    'sex', v_m.sex,
    'blood_group', case when v_ep.show_blood_group then v_m.blood_group end,
    'allergies', case when v_ep.show_allergies then (
      select coalesce(jsonb_agg(jsonb_build_object('allergen', a.allergen, 'severity', a.severity, 'reaction', a.reaction) order by a.severity desc), '[]')
        from public.allergies a where a.family_member_id = v_m.id) end,
    'conditions', case when v_ep.show_conditions then (
      select coalesce(jsonb_agg(c.name order by c.name), '[]')
        from public.medical_conditions c where c.family_member_id = v_m.id and c.is_active and c.kind = 'chronic') end,
    'medications', case when v_ep.show_medications then (
      select coalesce(jsonb_agg(jsonb_build_object('name', md.name, 'strength', md.strength) order by md.name), '[]')
        from public.medications md where md.family_member_id = v_m.id and md.status = 'active') end,
    'emergency_contacts', v_ep.emergency_contacts,
    'notes', v_ep.additional_notes,
    'updated_at', v_ep.updated_at
  ));
end;
$$;
grant execute on function public.get_emergency_profile(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- prescriptions
-- Turns a user-reviewed prescription into verified items, and (only for items the user
-- ticked) into medications + schedules. Runs as the caller, so RLS applies to every write.
create or replace function public.confirm_prescription(p_prescription uuid, p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_rx public.prescriptions;
  v_item jsonb;
  v_item_id uuid;
  v_med_id uuid;
  v_pos int := 0;
  v_start date := coalesce((p_payload ->> 'start_date')::date, current_date);
  v_tz text := coalesce(p_payload ->> 'timezone', 'Asia/Dhaka');
  v_meds uuid[] := '{}';
  v_times time[];
  v_duration int;
begin
  select * into v_rx from public.prescriptions where id = p_prescription;
  if v_rx.id is null or not public.can_edit_member(v_rx.family_member_id) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_payload -> 'items') <> 'array' or jsonb_array_length(p_payload -> 'items') = 0 then
    raise exception 'at least one medicine is required' using errcode = '22023';
  end if;

  delete from public.prescription_items where prescription_id = p_prescription;

  for v_item in select * from jsonb_array_elements(p_payload -> 'items') loop
    v_duration := nullif(v_item ->> 'duration_days', '')::int;
    insert into public.prescription_items (
      prescription_id, position, medicine_name, catalog_id, strength, dosage_form, dose, dose_pattern,
      frequency_text, timing, duration_days, instructions, ai_confidence, user_verified)
    values (
      p_prescription, v_pos, trim(v_item ->> 'medicine_name'), nullif(v_item ->> 'catalog_id', '')::uuid,
      nullif(v_item ->> 'strength', ''), nullif(v_item ->> 'dosage_form', ''), nullif(v_item ->> 'dose', ''),
      nullif(v_item ->> 'dose_pattern', ''), nullif(v_item ->> 'frequency_text', ''), nullif(v_item ->> 'timing', ''),
      v_duration, nullif(v_item ->> 'instructions', ''), nullif(v_item ->> 'ai_confidence', '')::numeric, true)
    returning id into v_item_id;
    v_pos := v_pos + 1;

    if coalesce((v_item ->> 'create_medication')::boolean, false) then
      select coalesce(array_agg(t::time order by t::time), '{}') into v_times
        from jsonb_array_elements_text(coalesce(v_item -> 'times', '[]')) t;
      insert into public.medications (
        family_member_id, prescription_item_id, catalog_id, name, generic_name, strength, dosage_form,
        dose_amount, dose_unit, instructions, start_date, end_date, stock_quantity)
      values (
        v_rx.family_member_id, v_item_id, nullif(v_item ->> 'catalog_id', '')::uuid, trim(v_item ->> 'medicine_name'),
        (select lower(generic_name) from public.medicine_catalog where id = nullif(v_item ->> 'catalog_id', '')::uuid),
        nullif(v_item ->> 'strength', ''), nullif(v_item ->> 'dosage_form', ''),
        coalesce(nullif(v_item ->> 'dose_amount', '')::numeric, 1), coalesce(nullif(v_item ->> 'dose_unit', ''), 'tablet'),
        nullif(v_item ->> 'instructions', ''), v_start,
        case when v_duration is not null then v_start + (v_duration - 1) end,
        nullif(v_item ->> 'stock_quantity', '')::numeric)
      returning id into v_med_id;
      insert into public.medication_schedules (medication_id, frequency, times, timezone, start_date, end_date)
      values (v_med_id, (case when cardinality(v_times) = 0 then 'as_needed' else 'daily' end)::public.schedule_frequency, v_times, v_tz, v_start,
              case when v_duration is not null then v_start + (v_duration - 1) end);
      v_meds := v_meds || v_med_id;
    end if;
  end loop;

  update public.prescriptions
     set doctor_name = coalesce(nullif(p_payload ->> 'doctor_name', ''), doctor_name),
         issued_date = coalesce(nullif(p_payload ->> 'issued_date', '')::date, issued_date),
         extraction_status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid()
   where id = p_prescription;

  return jsonb_build_object('prescription_id', p_prescription, 'medication_ids', to_jsonb(v_meds));
end;
$$;

-- ---------------------------------------------------------------- medicines
create or replace function public.search_medicines(p_query text, p_limit int default 20)
returns table (
  id uuid, brand_name text, generic_name text, strength text, dosage_form text, manufacturer text,
  is_verified boolean, unit_price numeric, pack_size int, price_date date, price_source text, score real
)
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with q as (select lower(trim(p_query)) as q)
  select c.id, c.brand_name, c.generic_name, c.strength, c.dosage_form, c.manufacturer, c.is_verified,
         p.unit_price, p.pack_size, p.effective_date, p.source,
         greatest(similarity(lower(c.brand_name), q.q), similarity(lower(c.generic_name), q.q)) as score
    from public.medicine_catalog c
    cross join q
    left join lateral (
      select mp.unit_price, mp.pack_size, mp.effective_date, mp.source
        from public.medicine_prices mp
       where mp.catalog_id = c.id and mp.verified_at is not null
       order by mp.effective_date desc limit 1
    ) p on true
   where c.is_active
     and char_length(q.q) >= 2
     and (lower(c.brand_name) like q.q || '%' or lower(c.generic_name) like '%' || q.q || '%'
          or lower(c.brand_name) % q.q or lower(c.generic_name) % q.q)
   order by (lower(c.brand_name) like q.q || '%') desc, score desc, c.brand_name
   limit least(greatest(p_limit, 1), 50)
$$;

-- Allergy + interaction check before adding a medication. Advisory only.
create or replace function public.check_medication_safety(p_member uuid, p_name text, p_generic text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_generic text := lower(nullif(trim(coalesce(p_generic, '')), ''));
  v_name text := lower(trim(p_name));
  v_allergies jsonb;
  v_interactions jsonb;
begin
  if not public.can_view_member(p_member) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('allergen', a.allergen, 'severity', a.severity)), '[]') into v_allergies
    from public.allergies a
   where a.family_member_id = p_member and a.allergen_type = 'drug'
     and (position(lower(a.allergen) in v_name) > 0
          or (v_generic is not null and (position(lower(a.allergen) in v_generic) > 0 or position(v_generic in lower(a.allergen)) > 0)));

  select coalesce(jsonb_agg(jsonb_build_object(
           'with_medication', m.name, 'severity', i.severity,
           'description_en', i.description_en, 'description_bn', i.description_bn, 'source', i.source)), '[]')
    into v_interactions
    from public.medications m
    join public.medicine_interactions i
      on (i.generic_a = least(v_generic, lower(m.generic_name)) and i.generic_b = greatest(v_generic, lower(m.generic_name)))
   where v_generic is not null and m.family_member_id = p_member and m.status = 'active' and m.generic_name is not null;

  return jsonb_build_object('allergy_matches', v_allergies, 'interactions', v_interactions);
end;
$$;

-- ---------------------------------------------------------------- directories (distance search)
create or replace function public.haversine_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision
language sql
immutable
as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)))
$$;

create or replace function public.nearby_hospitals(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 10,
  p_type public.facility_type default null, p_query text default null, p_limit int default 30
)
returns table (
  id uuid, name_en text, name_bn text, facility_type public.facility_type, address text, district text,
  latitude double precision, longitude double precision, phone text, emergency_phone text,
  is_24_7 boolean, is_verified boolean, services text[], distance_km double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  select h.id, h.name_en, h.name_bn, h.facility_type, h.address, h.district, h.latitude, h.longitude,
         h.phone, h.emergency_phone, h.is_24_7, h.is_verified, h.services,
         round(public.haversine_km(p_lat, p_lng, h.latitude, h.longitude)::numeric, 2)::double precision as d
    from public.hospitals h
   where h.is_active
     and h.latitude between p_lat - p_radius_km / 111.0 and p_lat + p_radius_km / 111.0
     and h.longitude between p_lng - p_radius_km / (111.0 * cos(radians(p_lat))) and p_lng + p_radius_km / (111.0 * cos(radians(p_lat)))
     and (p_type is null or h.facility_type = p_type)
     and (p_query is null or lower(h.name_en) like '%' || lower(p_query) || '%' or h.name_bn like '%' || p_query || '%')
     and public.haversine_km(p_lat, p_lng, h.latitude, h.longitude) <= p_radius_km
   order by d
   limit least(greatest(p_limit, 1), 100)
$$;

create or replace function public.nearby_pharmacies(
  p_lat double precision, p_lng double precision, p_radius_km double precision default 5,
  p_catalog_id uuid default null, p_open_24_7 boolean default false, p_limit int default 30
)
returns table (
  id uuid, name_en text, name_bn text, address text, district text, latitude double precision, longitude double precision,
  phone text, is_24_7 boolean, opening_hours jsonb, hours_verified boolean, is_verified boolean,
  in_stock boolean, stock_reported_at timestamptz, distance_km double precision
)
language sql
stable
security invoker
set search_path = public
as $$
  select ph.id, ph.name_en, ph.name_bn, ph.address, ph.district, ph.latitude, ph.longitude, ph.phone, ph.is_24_7,
         case when ph.hours_verified then ph.opening_hours end, ph.hours_verified, ph.is_verified,
         inv.in_stock, inv.reported_at,
         round(public.haversine_km(p_lat, p_lng, ph.latitude, ph.longitude)::numeric, 2)::double precision as d
    from public.pharmacies ph
    left join public.pharmacy_inventory inv on inv.pharmacy_id = ph.id and inv.catalog_id = p_catalog_id
   where ph.is_active
     and ph.latitude between p_lat - p_radius_km / 111.0 and p_lat + p_radius_km / 111.0
     and ph.longitude between p_lng - p_radius_km / (111.0 * cos(radians(p_lat))) and p_lng + p_radius_km / (111.0 * cos(radians(p_lat)))
     and (not p_open_24_7 or ph.is_24_7)
     and (p_catalog_id is null or inv.in_stock)
     and public.haversine_km(p_lat, p_lng, ph.latitude, ph.longitude) <= p_radius_km
   order by d
   limit least(greatest(p_limit, 1), 100)
$$;

-- ---------------------------------------------------------------- blood donors
create or replace function public.compatible_donor_groups(p_recipient public.blood_group)
returns public.blood_group[]
language sql
immutable
as $$
  select case p_recipient
    when 'O-'  then array['O-']::public.blood_group[]
    when 'O+'  then array['O+', 'O-']::public.blood_group[]
    when 'A-'  then array['A-', 'O-']::public.blood_group[]
    when 'A+'  then array['A+', 'A-', 'O+', 'O-']::public.blood_group[]
    when 'B-'  then array['B-', 'O-']::public.blood_group[]
    when 'B+'  then array['B+', 'B-', 'O+', 'O-']::public.blood_group[]
    when 'AB-' then array['AB-', 'A-', 'B-', 'O-']::public.blood_group[]
    when 'AB+' then array['AB+', 'AB-', 'A+', 'A-', 'B+', 'B-', 'O+', 'O-']::public.blood_group[]
  end
$$;

-- Discovery without contact details. Distances are rounded to protect donor location.
create or replace function public.search_blood_donors(
  p_group public.blood_group, p_district text default null, p_lat double precision default null,
  p_lng double precision default null, p_include_compatible boolean default false, p_limit int default 30
)
returns table (
  donor_id uuid, blood_group public.blood_group, district text, upazila text,
  approx_distance_km int, months_since_donation int, likely_eligible boolean, shares_phone boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  return query
    select d.id, d.blood_group, d.district, d.upazila,
           case when p_lat is not null and d.approx_latitude is not null
                then greatest(1, round(public.haversine_km(p_lat, p_lng, d.approx_latitude::float8, d.approx_longitude::float8))::int) end,
           case when d.last_donation_date is not null
                then (extract(year from age(current_date, d.last_donation_date)) * 12 + extract(month from age(current_date, d.last_donation_date)))::int end,
           (d.last_donation_date is null or d.last_donation_date <= current_date - 90),
           d.share_phone
      from public.blood_donors d
      join public.profiles pr on pr.id = d.user_id and pr.status = 'active'
     where d.is_available
       and d.moderation_status = 'approved'
       and d.user_id <> auth.uid()
       and (case when p_include_compatible then d.blood_group = any (public.compatible_donor_groups(p_group)) else d.blood_group = p_group end)
       and (p_district is null or lower(d.district) = lower(p_district))
     order by (d.last_donation_date is null or d.last_donation_date <= current_date - 90) desc,
              case when p_lat is not null and d.approx_latitude is not null
                   then public.haversine_km(p_lat, p_lng, d.approx_latitude::float8, d.approx_longitude::float8) end nulls last,
              d.updated_at desc
     limit least(greatest(p_limit, 1), 50);
end;
$$;

-- Returns the phone number only if the donor opted to share it; otherwise notifies the donor.
-- Max 10 reveals per user per 24 h; every reveal is logged.
create or replace function public.reveal_donor_contact(p_donor uuid, p_request uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_d public.blood_donors;
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_d from public.blood_donors where id = p_donor and is_available and moderation_status = 'approved';
  if v_d.id is null or v_d.user_id = auth.uid() then
    raise exception 'donor not available' using errcode = 'P0002';
  end if;
  select count(*) into v_count from public.donor_contact_reveals where revealed_to = auth.uid() and created_at > now() - interval '24 hours';
  if v_count >= 10 then
    raise exception 'daily contact limit reached' using errcode = 'P0001';
  end if;
  insert into public.donor_contact_reveals (donor_id, revealed_to, blood_request_id) values (p_donor, auth.uid(), p_request);
  insert into public.notifications (user_id, type, title, body, data, dedupe_key)
  values (v_d.user_id, 'blood_request', 'Someone needs blood',
          'A MediBox user is looking for a ' || v_d.blood_group || ' donor near you.',
          jsonb_build_object('request_id', p_request),
          'donor-contact:' || p_donor || ':' || auth.uid() || ':' || current_date)
  on conflict do nothing;
  perform public.log_audit('donor.contact', 'blood_donor', p_donor::text, jsonb_build_object('shared_phone', v_d.share_phone));
  return jsonb_build_object('phone', case when v_d.share_phone then v_d.phone end, 'donor_notified', true);
end;
$$;

-- ---------------------------------------------------------------- summaries & analytics (invoker)
create or replace function public.get_member_summary(p_member uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare v_m public.family_members;
begin
  select * into v_m from public.family_members where id = p_member;
  if v_m.id is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'member', jsonb_build_object('id', v_m.id, 'name', v_m.full_name, 'relationship', v_m.relationship,
      'date_of_birth', v_m.date_of_birth, 'sex', v_m.sex, 'blood_group', v_m.blood_group, 'height_cm', v_m.height_cm),
    'allergies', (select coalesce(jsonb_agg(jsonb_build_object('allergen', allergen, 'type', allergen_type, 'severity', severity, 'reaction', reaction)), '[]')
                    from public.allergies where family_member_id = p_member),
    'conditions', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'active', is_active, 'diagnosed', diagnosed_date) order by is_active desc, diagnosed_date desc nulls last), '[]')
                     from public.medical_conditions where family_member_id = p_member),
    'medications', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'strength', strength, 'dose', dose_amount || ' ' || dose_unit,
                        'instructions', instructions, 'since', start_date) order by name), '[]')
                      from public.medications where family_member_id = p_member and status = 'active'),
    'recent_visits', (select coalesce(jsonb_agg(v order by v ->> 'date' desc), '[]') from (
                        select jsonb_build_object('doctor', doctor_name, 'specialty', specialty, 'date', visit_date, 'reason', reason) v
                          from public.doctor_visits where family_member_id = p_member order by visit_date desc limit 5) s),
    'abnormal_results', (select coalesce(jsonb_agg(x), '[]') from (
                           select jsonb_build_object('test', r.test_name, 'value', coalesce(r.value_numeric::text, r.value_text),
                                  'unit', r.unit, 'flag', r.flag, 'date', lr.report_date) x
                             from public.lab_report_results r join public.lab_reports lr on lr.id = r.lab_report_id
                            where lr.family_member_id = p_member and r.flag not in ('normal', 'unknown') and lr.confirmed_at is not null
                            order by lr.report_date desc nulls last limit 15) s),
    'latest_metrics', (select coalesce(jsonb_object_agg(metric_type, jsonb_build_object('value', value, 'value2', value2, 'unit', unit, 'at', measured_at)), '{}')
                         from (select distinct on (metric_type) metric_type, value, value2, unit, measured_at
                                 from public.health_metrics where family_member_id = p_member order by metric_type, measured_at desc) s)
  );
end;
$$;

create or replace function public.lab_trend(p_member uuid, p_test_key text)
returns table (report_date date, value numeric, unit text, flag public.lab_flag, ref_low numeric, ref_high numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select lr.report_date, r.value_numeric, r.unit, r.flag, r.ref_low, r.ref_high
    from public.lab_report_results r
    join public.lab_reports lr on lr.id = r.lab_report_id
   where lr.family_member_id = p_member and r.test_key = p_test_key and r.value_numeric is not null
     and lr.confirmed_at is not null
   order by lr.report_date nulls last
$$;

create or replace function public.monthly_expenses(p_member uuid default null, p_months int default 6)
returns table (month date, category public.expense_category, total numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select date_trunc('month', e.expense_date)::date, e.category, sum(e.amount)
    from public.health_expenses e
   where (p_member is null or e.family_member_id = p_member)
     and e.expense_date >= (date_trunc('month', current_date) - make_interval(months => greatest(p_months, 1) - 1))::date
   group by 1, 2
   order by 1, 2
$$;

create or replace function public.mark_all_notifications_read()
returns void
language sql
security invoker
set search_path = public
as $$ update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null $$;

-- Health timeline: a union over the member's history. security_invoker → caller's RLS applies.
create or replace view public.health_timeline with (security_invoker = true) as
  select family_member_id, 'record'::text as kind, id as ref_id, record_date::timestamptz as occurred_at, title, record_type::text as subtitle
    from public.medical_records
  union all
  select family_member_id, 'prescription', id, coalesce(issued_date::timestamptz, created_at), coalesce(doctor_name, 'Prescription'), doctor_specialty
    from public.prescriptions where extraction_status = 'confirmed'
  union all
  select family_member_id, 'visit', id, visit_date::timestamptz, doctor_name, specialty
    from public.doctor_visits
  union all
  select family_member_id, 'lab_report', id, coalesce(report_date::timestamptz, created_at), coalesce(lab_name, 'Lab report'), null
    from public.lab_reports where confirmed_at is not null
  union all
  select family_member_id, 'medication_start', id, start_date::timestamptz, name, strength
    from public.medications
  union all
  select family_member_id, 'appointment', id, scheduled_at, doctor_name, facility_name
    from public.appointments
  union all
  select family_member_id, 'condition', id, coalesce(diagnosed_date::timestamptz, created_at), name, kind::text
    from public.medical_conditions
  union all
  select family_member_id, 'metric', id, measured_at, metric_type::text,
         case when value2 is not null then value::text || '/' || value2::text else value::text end || ' ' || unit
    from public.health_metrics;

-- ---------------------------------------------------------------- admin
create or replace function public.admin_set_user_status(p_user uuid, p_status public.account_status, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'cannot change your own status' using errcode = '22023';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user and role = 'super_admin') and not public.has_role('super_admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.profiles set status = p_status where id = p_user;
  perform public.log_audit('user.set_status', 'profile', p_user::text, jsonb_build_object('status', p_status, 'reason', left(p_reason, 300)));
end;
$$;

-- Aggregates only — no individual medical data.
create or replace function public.admin_dashboard_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_any_role(array['super_admin', 'admin']::public.app_role[]) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'users_total', (select count(*) from public.profiles),
    'users_new_7d', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'users_suspended', (select count(*) from public.profiles where status = 'suspended'),
    'family_members_total', (select count(*) from public.family_members),
    'records_total', (select count(*) from public.medical_records),
    'active_medications', (select count(*) from public.medications where status = 'active'),
    'donors_available', (select count(*) from public.blood_donors where is_available and moderation_status = 'approved'),
    'blood_requests_open', (select count(*) from public.blood_requests where status = 'open'),
    'complaints_open', (select count(*) from public.user_complaints where status in ('open', 'in_progress')),
    'articles_published', (select count(*) from public.health_articles where status = 'published'),
    'articles_in_review', (select count(*) from public.health_articles where status = 'in_review'),
    'ai_calls_24h', (select count(*) from public.ai_usage_logs where created_at > now() - interval '24 hours'),
    'ai_errors_24h', (select count(*) from public.ai_usage_logs where created_at > now() - interval '24 hours' and status <> 'success'),
    'signups_by_day', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'count', c) order by d), '[]') from (
        select date_trunc('day', created_at)::date d, count(*) c from public.profiles
         where created_at > now() - interval '30 days' group by 1) s),
    'ai_by_feature', (select coalesce(jsonb_object_agg(feature, c), '{}') from (
        select feature, count(*) c from public.ai_usage_logs where created_at > now() - interval '30 days' group by 1) s)
  );
end;
$$;

-- Staff need user emails for support; expose only email + created date, never medical data.
create or replace function public.admin_list_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns table (id uuid, email text, full_name text, phone text, status public.account_status, created_at timestamptz, roles public.app_role[])
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.has_any_role(array['super_admin', 'admin', 'support_staff']::public.app_role[]) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select p.id, u.email::text, p.full_name, p.phone, p.status, p.created_at,
           coalesce((select array_agg(r.role) from public.user_roles r where r.user_id = p.id), '{}')
      from public.profiles p join auth.users u on u.id = p.id
     where p_search is null or u.email ilike '%' || p_search || '%' or p.full_name ilike '%' || p_search || '%' or p.phone like '%' || p_search || '%'
     order by p.created_at desc
     limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
end;
$$;

-- AI rate limit check used by Edge Functions (service role) — counts calls in the last hour.
create or replace function public.ai_calls_last_hour(p_user uuid, p_feature text)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int from public.ai_usage_logs
   where user_id = p_user and feature = p_feature and created_at > now() - interval '1 hour' and status <> 'rate_limited'
$$;
revoke execute on function public.ai_calls_last_hour(uuid, text) from public, anon, authenticated;

grant execute on function public.resolve_record_share(text) to service_role;
grant execute on function public.ai_calls_last_hour(uuid, text) to service_role;
grant execute on function public.log_audit(text, text, text, jsonb) to service_role;
