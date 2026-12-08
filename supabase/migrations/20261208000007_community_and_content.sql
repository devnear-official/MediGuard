-- MediBox — 0007: blood donor network, health articles, complaints

create table public.blood_donors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  blood_group public.blood_group not null,
  district text not null,
  upazila text,
  -- Coarse location only (rounded to ~1 km) to protect donor privacy.
  approx_latitude numeric(6, 2),
  approx_longitude numeric(6, 2),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  share_phone boolean not null default false,
  is_available boolean not null default true,
  last_donation_date date check (last_donation_date is null or last_donation_date <= current_date),
  moderation_status public.moderation_status not null default 'approved',
  moderation_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blood_donors_search_idx on public.blood_donors (blood_group, district)
  where is_available and moderation_status = 'approved';
create trigger blood_donors_updated_at before update on public.blood_donors
  for each row execute function public.set_updated_at();

create table public.blood_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  blood_group public.blood_group not null,
  units_needed int not null check (units_needed between 1 and 20),
  hospital_name text not null check (char_length(hospital_name) between 2 and 200),
  district text not null,
  needed_by timestamptz not null,
  contact_phone text not null check (contact_phone ~ '^\+[1-9][0-9]{7,14}$'),
  patient_note text check (char_length(patient_note) <= 300),
  status public.blood_request_status not null default 'open',
  moderation_status public.moderation_status not null default 'approved',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blood_requests_open_idx on public.blood_requests (blood_group, district, needed_by)
  where status = 'open' and moderation_status = 'approved';
create trigger blood_requests_updated_at before update on public.blood_requests
  for each row execute function public.set_updated_at();

-- Rate-limit request creation: at most 3 open requests per user.
create or replace function public.blood_requests_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.blood_requests where requester_id = new.requester_id and status = 'open') >= 3 then
    raise exception 'too many open blood requests' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger blood_requests_limit_trg before insert on public.blood_requests
  for each row execute function public.blood_requests_limit();

-- Every donor phone reveal is logged (privacy + abuse prevention).
create table public.donor_contact_reveals (
  id uuid primary key default gen_random_uuid(),
  donor_id uuid not null references public.blood_donors (id) on delete cascade,
  revealed_to uuid not null references auth.users (id) on delete cascade,
  blood_request_id uuid references public.blood_requests (id) on delete set null,
  created_at timestamptz not null default now()
);
create index donor_contact_reveals_user_idx on public.donor_contact_reveals (revealed_to, created_at desc);

create table public.health_articles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,120}$'),
  category text not null,
  title_en text,
  title_bn text,
  summary_en text,
  summary_bn text,
  body_en text,
  body_bn text,
  tags text[] not null default '{}',
  cover_path text,
  sources jsonb not null default '[]',
  status public.article_status not null default 'draft',
  author_id uuid references auth.users (id) on delete set null,
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (title_en is not null or title_bn is not null),
  -- Nothing reaches users without medical review.
  check (status not in ('approved', 'published') or (reviewed_by is not null and reviewed_at is not null))
);
create index health_articles_published_idx on public.health_articles (category, published_at desc) where status = 'published';
create index health_articles_search_idx on public.health_articles using gin (
  to_tsvector('simple', coalesce(title_en, '') || ' ' || coalesce(title_bn, '') || ' ' || coalesce(summary_en, '') || ' ' || coalesce(summary_bn, ''))
);
create trigger health_articles_updated_at before update on public.health_articles
  for each row execute function public.set_updated_at();

-- Workflow enforcement: only medical reviewers approve; content staff cannot self-approve.
create or replace function public.health_articles_workflow()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- service role / migrations bypass (no JWT)
  if auth.uid() is null then
    return new;
  end if;
  if new.status in ('approved', 'published')
     and (tg_op = 'INSERT' or old.status not in ('approved', 'published')) then
    if not public.has_any_role(array['medical_reviewer', 'super_admin']::public.app_role[]) then
      raise exception 'only a medical reviewer can approve an article' using errcode = '42501';
    end if;
    if new.status = 'approved' or new.reviewed_by is null then
      new.reviewed_by := auth.uid();
      new.reviewed_at := now();
    end if;
  end if;
  -- Editing the body of an approved/published article sends it back to review.
  if tg_op = 'UPDATE' and old.status in ('approved', 'published')
     and (new.body_en is distinct from old.body_en or new.body_bn is distinct from old.body_bn
          or new.title_en is distinct from old.title_en or new.title_bn is distinct from old.title_bn)
     and not public.has_any_role(array['medical_reviewer', 'super_admin']::public.app_role[]) then
    new.status := 'in_review';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.published_at := null;
  end if;
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  if tg_op = 'INSERT' and new.author_id is null then
    new.author_id := auth.uid();
  end if;
  return new;
end;
$$;
create trigger health_articles_workflow_trg before insert or update on public.health_articles
  for each row execute function public.health_articles_workflow();

create table public.article_bookmarks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  article_id uuid not null references public.health_articles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);

create table public.user_complaints (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject text not null check (char_length(subject) between 3 and 200),
  body text not null check (char_length(body) between 10 and 5000),
  -- Optional reference to reported content (e.g. a blood request)
  related_entity text,
  related_id uuid,
  status public.complaint_status not null default 'open',
  assigned_to uuid references auth.users (id) on delete set null,
  staff_note text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_complaints_status_idx on public.user_complaints (status, created_at desc);
create trigger user_complaints_updated_at before update on public.user_complaints
  for each row execute function public.set_updated_at();
