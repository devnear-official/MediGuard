-- MediBox — 0008: health tracking, appointments, expenses, notifications,
-- emergency medical ID, AI usage, audit log, and new-user bootstrap

create table public.health_metrics (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  metric_type public.metric_type not null,
  value numeric(7, 2) not null,
  -- Diastolic for blood pressure
  value2 numeric(7, 2),
  unit text not null,
  context text check (context is null or context in ('fasting', 'after_meal', 'random', 'resting', 'other')),
  measured_at timestamptz not null,
  note text check (char_length(note) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (metric_type <> 'blood_pressure' or (value2 is not null and value2 < value)),
  check (
    (metric_type = 'weight' and value between 0.5 and 400) or
    (metric_type = 'height' and value between 30 and 250) or
    (metric_type = 'blood_pressure' and value between 50 and 300) or
    (metric_type = 'blood_glucose' and value between 1 and 50) or
    (metric_type = 'heart_rate' and value between 20 and 250) or
    (metric_type = 'spo2' and value between 50 and 100) or
    (metric_type = 'temperature' and value between 90 and 110)
  )
);
create index health_metrics_member_type_idx on public.health_metrics (family_member_id, metric_type, measured_at desc);

create table public.health_goals (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  metric_type public.metric_type not null,
  target_value numeric(7, 2) not null,
  target_date date,
  reminder_time time,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index health_goals_member_idx on public.health_goals (family_member_id) where active;
create trigger health_goals_updated_at before update on public.health_goals
  for each row execute function public.set_updated_at();

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  doctor_name text not null,
  facility_name text,
  scheduled_at timestamptz not null,
  reason text,
  status public.appointment_status not null default 'scheduled',
  reminder_minutes_before int not null default 60 check (reminder_minutes_before between 0 and 10080),
  doctor_visit_id uuid references public.doctor_visits (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index appointments_member_idx on public.appointments (family_member_id, scheduled_at);
create index appointments_upcoming_idx on public.appointments (scheduled_at) where status = 'scheduled';
create trigger appointments_updated_at before update on public.appointments
  for each row execute function public.set_updated_at();

create table public.health_expenses (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  category public.expense_category not null,
  amount numeric(12, 2) not null check (amount > 0),
  currency char(3) not null default 'BDT',
  expense_date date not null,
  description text,
  vendor text,
  medical_record_id uuid references public.medical_records (id) on delete set null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index health_expenses_member_date_idx on public.health_expenses (family_member_id, expense_date desc);
create trigger health_expenses_updated_at before update on public.health_expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- notifications
create table public.notification_preferences (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  medication_reminders boolean not null default true,
  appointment_reminders boolean not null default true,
  refill_reminders boolean not null default true,
  follow_up_reminders boolean not null default true,
  caregiver_alerts boolean not null default true,
  record_reminders boolean not null default true,
  blood_requests boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  family_member_id uuid references public.family_members (id) on delete cascade,
  type public.notification_type not null,
  title text not null,
  body text not null,
  data jsonb not null default '{}',
  -- Prevents duplicate notifications (e.g. "refill:<medication>:<date>")
  dedupe_key text,
  scheduled_for timestamptz not null default now(),
  sent_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
-- Not partial, so PostgREST upserts can target it (NULL dedupe keys never conflict).
create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_pending_idx on public.notifications (scheduled_for) where sent_at is null;

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  token text not null unique,
  platform text not null check (platform in ('android', 'ios', 'web')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);

-- ---------------------------------------------------------------- emergency ID
create table public.emergency_profiles (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null unique references public.family_members (id) on delete cascade,
  -- SHA-256 of the token encoded in the QR code. Rotating the token revokes old QR codes.
  token_hash text unique,
  is_enabled boolean not null default false,
  show_blood_group boolean not null default true,
  show_allergies boolean not null default true,
  show_conditions boolean not null default true,
  show_medications boolean not null default false,
  emergency_contacts jsonb not null default '[]' check (jsonb_typeof(emergency_contacts) = 'array' and jsonb_array_length(emergency_contacts) <= 5),
  additional_notes text check (char_length(additional_notes) <= 500),
  token_rotated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger emergency_profiles_updated_at before update on public.emergency_profiles
  for each row execute function public.set_updated_at();

create table public.emergency_access_logs (
  id uuid primary key default gen_random_uuid(),
  emergency_profile_id uuid not null references public.emergency_profiles (id) on delete cascade,
  accessed_at timestamptz not null default now(),
  user_agent text,
  ip_hash text
);
create index emergency_access_logs_profile_idx on public.emergency_access_logs (emergency_profile_id, accessed_at desc);

-- ---------------------------------------------------------------- AI + audit
create table public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  feature text not null check (feature in ('prescription_ocr', 'lab_ocr', 'lab_explain', 'assistant', 'medical_summary', 'document_extract')),
  model text not null,
  status text not null check (status in ('success', 'validation_failed', 'provider_error', 'rate_limited', 'rejected')),
  input_tokens int,
  output_tokens int,
  latency_ms int,
  error_code text,
  created_at timestamptz not null default now()
);
create index ai_usage_logs_user_idx on public.ai_usage_logs (user_id, created_at desc);
create index ai_usage_logs_created_idx on public.ai_usage_logs (created_at desc);

create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  family_member_id uuid references public.family_members (id) on delete cascade,
  title text,
  -- The user explicitly allowed the assistant to read this member's records.
  context_authorized boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, updated_at desc);
create trigger ai_conversations_updated_at before update on public.ai_conversations
  for each row execute function public.set_updated_at();

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) <= 8000),
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);

-- Audit log: metadata only — never copies medical content.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

-- ---------------------------------------------------------------- new-user bootstrap
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1), '');
  v_lang public.app_language := case when new.raw_user_meta_data ->> 'preferred_language' = 'en' then 'en' else 'bn' end;
begin
  insert into public.profiles (id, full_name, preferred_language)
  values (new.id, left(v_name, 100), v_lang)
  on conflict (id) do nothing;

  insert into public.family_members (owner_id, linked_user_id, full_name, relationship)
  values (new.id, new.id, left(coalesce(nullif(v_name, ''), 'Me'), 100), 'self')
  on conflict do nothing;

  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
