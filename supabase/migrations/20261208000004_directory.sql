-- MediBox — 0004: medicine catalogue, prices, interactions, hospitals, pharmacies
-- These are admin-managed reference data. Every row records its source; nothing
-- is shown as "verified" until a staff member verifies it.

create table public.medicine_catalog (
  id uuid primary key default gen_random_uuid(),
  brand_name text not null check (char_length(brand_name) between 1 and 200),
  generic_name text not null check (char_length(generic_name) between 1 and 200),
  strength text check (char_length(strength) <= 60),
  dosage_form text check (char_length(dosage_form) <= 60),
  manufacturer text check (char_length(manufacturer) <= 200),
  description_en text,
  description_bn text,
  source text not null check (char_length(source) >= 3),
  is_verified boolean not null default false,
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not is_verified or (verified_by is not null and verified_at is not null))
);
create index medicine_catalog_brand_trgm on public.medicine_catalog using gin (lower(brand_name) extensions.gin_trgm_ops);
create index medicine_catalog_generic_trgm on public.medicine_catalog using gin (lower(generic_name) extensions.gin_trgm_ops);
create index medicine_catalog_generic_idx on public.medicine_catalog (lower(generic_name));
create unique index medicine_catalog_unique on public.medicine_catalog (
  lower(brand_name), lower(generic_name), coalesce(lower(strength), ''), coalesce(lower(dosage_form), ''), coalesce(lower(manufacturer), '')
);
create trigger medicine_catalog_updated_at before update on public.medicine_catalog
  for each row execute function public.set_updated_at();

create table public.medicine_prices (
  id uuid primary key default gen_random_uuid(),
  catalog_id uuid not null references public.medicine_catalog (id) on delete cascade,
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  pack_size int check (pack_size is null or pack_size > 0),
  pack_price numeric(12, 2) generated always as (case when pack_size is null then null else unit_price * pack_size end) stored,
  currency char(3) not null default 'BDT',
  effective_date date not null,
  source text not null check (char_length(source) >= 3),
  verified_by uuid references auth.users (id) on delete set null,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
create index medicine_prices_catalog_idx on public.medicine_prices (catalog_id, effective_date desc);

-- Known drug–drug interactions between generic names (stored lower-case, a < b).
create table public.medicine_interactions (
  id uuid primary key default gen_random_uuid(),
  generic_a text not null,
  generic_b text not null,
  severity text not null check (severity in ('minor', 'moderate', 'major', 'contraindicated')),
  description_en text not null,
  description_bn text,
  source text not null check (char_length(source) >= 3),
  reviewed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (generic_a = lower(generic_a) and generic_b = lower(generic_b) and generic_a < generic_b),
  unique (generic_a, generic_b)
);

create table public.hospitals (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (char_length(name_en) between 2 and 200),
  name_bn text,
  facility_type public.facility_type not null,
  division text not null,
  district text not null,
  upazila text,
  address text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  phone text,
  emergency_phone text,
  website text,
  services text[] not null default '{}',
  is_24_7 boolean not null default false,
  source text,
  is_verified boolean not null default false,
  verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hospitals_geo_idx on public.hospitals (latitude, longitude) where is_active;
create index hospitals_district_idx on public.hospitals (district, facility_type) where is_active;
create index hospitals_name_trgm on public.hospitals using gin (lower(name_en) extensions.gin_trgm_ops);
create trigger hospitals_updated_at before update on public.hospitals
  for each row execute function public.set_updated_at();

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name_en text not null check (char_length(name_en) between 2 and 200),
  name_bn text,
  division text not null,
  district text not null,
  upazila text,
  address text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  phone text,
  is_24_7 boolean not null default false,
  -- {"sat":[["09:00","22:00"]], ...}; null = unknown. Only shown when hours_verified.
  opening_hours jsonb,
  hours_verified boolean not null default false,
  source text,
  is_verified boolean not null default false,
  verified_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pharmacies_geo_idx on public.pharmacies (latitude, longitude) where is_active;
create index pharmacies_district_idx on public.pharmacies (district) where is_active;
create trigger pharmacies_updated_at before update on public.pharmacies
  for each row execute function public.set_updated_at();

-- Medicine availability, only where a pharmacy partner provides it.
create table public.pharmacy_inventory (
  pharmacy_id uuid not null references public.pharmacies (id) on delete cascade,
  catalog_id uuid not null references public.medicine_catalog (id) on delete cascade,
  in_stock boolean not null,
  reported_at timestamptz not null default now(),
  source text not null,
  primary key (pharmacy_id, catalog_id)
);
create index pharmacy_inventory_catalog_idx on public.pharmacy_inventory (catalog_id) where in_stock;

-- WHO Child Growth Standards LMS parameters (imported from official WHO tables).
create table public.growth_reference (
  indicator text not null check (indicator in ('weight_for_age', 'length_height_for_age', 'bmi_for_age', 'head_circumference_for_age')),
  sex public.sex_type not null check (sex in ('male', 'female')),
  age_months int not null check (age_months between 0 and 228),
  l numeric not null,
  m numeric not null check (m > 0),
  s numeric not null check (s > 0),
  source text not null,
  primary key (indicator, sex, age_months)
);
