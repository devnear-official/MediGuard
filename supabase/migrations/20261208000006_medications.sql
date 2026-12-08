-- MediBox — 0006: medications, schedules, dose logs, inventory

create table public.medications (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  prescription_item_id uuid references public.prescription_items (id) on delete set null,
  catalog_id uuid references public.medicine_catalog (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  generic_name text,
  strength text,
  dosage_form text,
  dose_amount numeric(8, 2) not null default 1 check (dose_amount > 0),
  dose_unit text not null default 'tablet',
  instructions text,
  start_date date not null default current_date,
  end_date date,
  status public.medication_status not null default 'active',
  stock_quantity numeric(10, 2) check (stock_quantity is null or stock_quantity >= 0),
  refill_threshold_days int not null default 5 check (refill_threshold_days between 0 and 90),
  expiry_date date,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index medications_member_idx on public.medications (family_member_id, status);
create trigger medications_updated_at before update on public.medications
  for each row execute function public.set_updated_at();

create table public.medication_schedules (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications (id) on delete cascade,
  frequency public.schedule_frequency not null,
  times time[] not null default '{}',
  days_of_week smallint[],
  interval_days int check (interval_days is null or interval_days between 1 and 90),
  timezone text not null default 'Asia/Dhaka',
  start_date date not null default current_date,
  end_date date,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (frequency = 'as_needed' or cardinality(times) between 1 and 8),
  check (frequency <> 'specific_days' or cardinality(days_of_week) between 1 and 7),
  check (frequency <> 'interval' or interval_days is not null),
  check (days_of_week is null or days_of_week <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  check (end_date is null or end_date >= start_date)
);
create index medication_schedules_med_idx on public.medication_schedules (medication_id) where active;
create trigger medication_schedules_updated_at before update on public.medication_schedules
  for each row execute function public.set_updated_at();

create table public.medication_logs (
  id uuid primary key default gen_random_uuid(),
  medication_id uuid not null references public.medications (id) on delete cascade,
  schedule_id uuid references public.medication_schedules (id) on delete set null,
  -- Denormalised for RLS and fast per-member queries; set by trigger, never by the client.
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  scheduled_for timestamptz not null,
  status public.dose_status not null,
  taken_at timestamptz,
  dose_amount numeric(8, 2),
  logged_by uuid default auth.uid() references auth.users (id) on delete set null,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Prevents duplicate logs for the same dose (also makes offline sync idempotent).
  unique (medication_id, scheduled_for)
);
create index medication_logs_member_time_idx on public.medication_logs (family_member_id, scheduled_for desc);
create trigger medication_logs_updated_at before update on public.medication_logs
  for each row execute function public.set_updated_at();

-- Keep family_member_id consistent with the medication, and keep stock in sync:
-- marking a dose "taken" consumes dose_amount; un-marking it puts it back.
create or replace function public.medication_logs_before()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member uuid;
  v_dose numeric;
begin
  select family_member_id, dose_amount into v_member, v_dose from public.medications where id = new.medication_id;
  if v_member is null then
    raise exception 'medication not found';
  end if;
  new.family_member_id := v_member;
  if new.dose_amount is null then
    new.dose_amount := v_dose;
  end if;
  if new.status = 'taken' and new.taken_at is null then
    new.taken_at := now();
  elsif new.status <> 'taken' then
    new.taken_at := null;
  end if;
  return new;
end;
$$;
create trigger medication_logs_before_write before insert or update on public.medication_logs
  for each row execute function public.medication_logs_before();

create or replace function public.medication_logs_stock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_delta numeric := 0;
begin
  if tg_op in ('UPDATE', 'DELETE') and old.status = 'taken' then
    v_delta := v_delta + coalesce(old.dose_amount, 0);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.status = 'taken' then
    v_delta := v_delta - coalesce(new.dose_amount, 0);
  end if;
  if v_delta <> 0 then
    update public.medications
       set stock_quantity = greatest(0, stock_quantity + v_delta)
     where id = coalesce(new.medication_id, old.medication_id)
       and stock_quantity is not null;
  end if;
  return null;
end;
$$;
create trigger medication_logs_stock_sync after insert or update or delete on public.medication_logs
  for each row execute function public.medication_logs_stock();
