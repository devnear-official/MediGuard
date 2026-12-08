-- MediBox — 0005: medical records, prescriptions, allergies, conditions, visits, lab reports

create table public.medical_records (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  record_type public.record_type not null,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  record_date date not null,
  provider_name text check (char_length(provider_name) <= 200),
  storage_path text,
  mime_type text check (mime_type is null or mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  file_size int check (file_size is null or file_size between 1 and 10485760),
  ocr_text text,
  tags text[] not null default '{}',
  in_offline_wallet boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('simple', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('simple', coalesce(provider_name, '')), 'B') ||
    setweight(to_tsvector('simple', coalesce(description, '')), 'C') ||
    setweight(to_tsvector('simple', coalesce(ocr_text, '')), 'D')
  ) stored,
  check ((storage_path is null) = (mime_type is null))
);
create index medical_records_member_idx on public.medical_records (family_member_id, record_date desc);
create index medical_records_search_idx on public.medical_records using gin (search);
create index medical_records_title_trgm on public.medical_records using gin (lower(title) extensions.gin_trgm_ops);
create unique index medical_records_storage_path_idx on public.medical_records (storage_path) where storage_path is not null;
create trigger medical_records_updated_at before update on public.medical_records
  for each row execute function public.set_updated_at();

-- Time-limited share links for a single record. Only the hash of the token is stored.
create table public.record_shares (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null references public.medical_records (id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  access_count int not null default 0,
  max_access int not null default 20 check (max_access between 1 and 1000),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '30 days')
);
create index record_shares_record_idx on public.record_shares (record_id);

create table public.prescriptions (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  medical_record_id uuid references public.medical_records (id) on delete set null,
  doctor_name text check (char_length(doctor_name) <= 120),
  doctor_specialty text check (char_length(doctor_specialty) <= 120),
  chamber text check (char_length(chamber) <= 200),
  issued_date date,
  advice text,
  follow_up text,
  extraction_status public.extraction_status not null default 'pending',
  -- Raw validated AI output, kept for audit. Never treated as verified data.
  extraction_raw jsonb,
  extraction_confidence numeric(3, 2) check (extraction_confidence between 0 and 1),
  confirmed_at timestamptz,
  confirmed_by uuid references auth.users (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((extraction_status = 'confirmed') = (confirmed_at is not null))
);
create index prescriptions_member_idx on public.prescriptions (family_member_id, issued_date desc nulls last);
create trigger prescriptions_updated_at before update on public.prescriptions
  for each row execute function public.set_updated_at();

create table public.prescription_items (
  id uuid primary key default gen_random_uuid(),
  prescription_id uuid not null references public.prescriptions (id) on delete cascade,
  position int not null default 0,
  medicine_name text not null check (char_length(medicine_name) between 1 and 200),
  catalog_id uuid references public.medicine_catalog (id) on delete set null,
  strength text,
  dosage_form text,
  dose text,
  dose_pattern text check (dose_pattern is null or dose_pattern ~ '^[0-9]+(\.[0-9]+)?(\+[0-9]+(\.[0-9]+)?){2,3}$'),
  frequency_text text,
  timing text check (timing is null or timing in ('before_meal', 'after_meal', 'with_meal', 'any')),
  duration_days int check (duration_days is null or duration_days between 1 and 3650),
  instructions text,
  ai_confidence numeric(3, 2) check (ai_confidence between 0 and 1),
  user_verified boolean not null default false,
  created_at timestamptz not null default now()
);
create index prescription_items_rx_idx on public.prescription_items (prescription_id, position);

create table public.allergies (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  allergen text not null check (char_length(allergen) between 1 and 120),
  allergen_type public.allergen_type not null,
  reaction text,
  severity public.allergy_severity not null,
  noted_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index allergies_member_idx on public.allergies (family_member_id);
create trigger allergies_updated_at before update on public.allergies
  for each row execute function public.set_updated_at();

create table public.medical_conditions (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  kind public.condition_kind not null,
  diagnosed_date date,
  resolved_date date,
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (resolved_date is null or diagnosed_date is null or resolved_date >= diagnosed_date)
);
create index medical_conditions_member_idx on public.medical_conditions (family_member_id);
create trigger medical_conditions_updated_at before update on public.medical_conditions
  for each row execute function public.set_updated_at();

create table public.doctor_visits (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  doctor_name text not null check (char_length(doctor_name) between 1 and 120),
  specialty text,
  facility_name text,
  visit_date date not null,
  reason text,
  notes text,
  follow_up_date date,
  fee numeric(12, 2) check (fee is null or fee >= 0),
  prescription_id uuid references public.prescriptions (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index doctor_visits_member_idx on public.doctor_visits (family_member_id, visit_date desc);
create trigger doctor_visits_updated_at before update on public.doctor_visits
  for each row execute function public.set_updated_at();

create table public.lab_reports (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  medical_record_id uuid references public.medical_records (id) on delete set null,
  lab_name text,
  report_date date,
  extraction_status public.extraction_status not null default 'pending',
  extraction_raw jsonb,
  extraction_confidence numeric(3, 2) check (extraction_confidence between 0 and 1),
  -- AI explanation (labelled as AI-generated, educational only)
  explanation jsonb,
  explanation_model text,
  explained_at timestamptz,
  confirmed_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lab_reports_member_idx on public.lab_reports (family_member_id, report_date desc nulls last);
create trigger lab_reports_updated_at before update on public.lab_reports
  for each row execute function public.set_updated_at();

create table public.lab_report_results (
  id uuid primary key default gen_random_uuid(),
  lab_report_id uuid not null references public.lab_reports (id) on delete cascade,
  position int not null default 0,
  test_name text not null check (char_length(test_name) between 1 and 200),
  test_key text generated always as (trim(regexp_replace(regexp_replace(lower(test_name), '\(.*?\)', '', 'g'), '[^a-z0-9]+', ' ', 'g'))) stored,
  value_numeric numeric,
  value_text text,
  unit text,
  ref_low numeric,
  ref_high numeric,
  ref_text text,
  flag public.lab_flag not null default 'unknown',
  ai_confidence numeric(3, 2) check (ai_confidence between 0 and 1),
  user_corrected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lab_report_results_report_idx on public.lab_report_results (lab_report_id, position);
create index lab_report_results_key_idx on public.lab_report_results (test_key);
create trigger lab_report_results_updated_at before update on public.lab_report_results
  for each row execute function public.set_updated_at();

-- Server-side flagging so the flag can never disagree with the stored range.
create or replace function public.lab_result_compute_flag()
returns trigger
language plpgsql
as $$
begin
  if new.value_numeric is null or (new.ref_low is null and new.ref_high is null) then
    new.flag := 'unknown';
  elsif new.ref_low is not null and new.value_numeric < new.ref_low then
    new.flag := case when new.ref_low > 0 and new.value_numeric < new.ref_low * 0.5 then 'critical_low' else 'low' end;
  elsif new.ref_high is not null and new.value_numeric > new.ref_high then
    new.flag := case when new.ref_high > 0 and new.value_numeric > new.ref_high * 1.5 then 'critical_high' else 'high' end;
  else
    new.flag := 'normal';
  end if;
  return new;
end;
$$;
create trigger lab_report_results_flag before insert or update of value_numeric, ref_low, ref_high on public.lab_report_results
  for each row execute function public.lab_result_compute_flag();
