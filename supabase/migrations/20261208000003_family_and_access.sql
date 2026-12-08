-- MediBox — 0003: family members, caregiver permissions and the access-control core

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- If the member has their own MediBox account, they also get owner-level access.
  linked_user_id uuid references auth.users (id) on delete set null,
  full_name text not null check (char_length(full_name) between 1 and 100),
  relationship public.relationship_type not null,
  date_of_birth date check (date_of_birth is null or date_of_birth <= current_date),
  sex public.sex_type not null default 'unspecified',
  blood_group public.blood_group,
  height_cm numeric(5, 1) check (height_cm is null or height_cm between 30 and 250),
  avatar_path text,
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index family_members_owner_idx on public.family_members (owner_id);
create index family_members_linked_idx on public.family_members (linked_user_id) where linked_user_id is not null;
-- One "self" profile per account
create unique index family_members_one_self on public.family_members (owner_id) where relationship = 'self';
create trigger family_members_updated_at before update on public.family_members
  for each row execute function public.set_updated_at();

create table public.caregiver_permissions (
  id uuid primary key default gen_random_uuid(),
  family_member_id uuid not null references public.family_members (id) on delete cascade,
  caregiver_user_id uuid references auth.users (id) on delete cascade,
  invite_email text not null check (invite_email = lower(invite_email)),
  invite_code_hash text,
  access_level public.caregiver_access_level not null default 'viewer',
  status public.invite_status not null default 'pending',
  granted_by uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'accepted' or caregiver_user_id is not null)
);
create index caregiver_permissions_member_idx on public.caregiver_permissions (family_member_id);
create index caregiver_permissions_caregiver_idx on public.caregiver_permissions (caregiver_user_id) where status = 'accepted';
create unique index caregiver_permissions_code_idx on public.caregiver_permissions (invite_code_hash) where invite_code_hash is not null;
create trigger caregiver_permissions_updated_at before update on public.caregiver_permissions
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------------------------------------
-- Access levels for a family member, from the point of view of auth.uid():
--   0 = none, 1 = viewer, 2 = editor, 3 = manager (may delete), 4 = owner (may share/grant)
-- Every member-scoped RLS policy is expressed through these functions. Admin roles do NOT
-- grant access to private medical data.
-- ------------------------------------------------------------------------------------------
create or replace function public.member_access_level(p_member uuid)
returns int
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(max(lvl), 0) from (
    select 4 as lvl
      from public.family_members fm
     where fm.id = p_member
       and (fm.owner_id = auth.uid() or fm.linked_user_id = auth.uid())
    union all
    select case cp.access_level when 'viewer' then 1 when 'editor' then 2 when 'manager' then 3 end
      from public.caregiver_permissions cp
     where cp.family_member_id = p_member
       and cp.caregiver_user_id = auth.uid()
       and cp.status = 'accepted'
       and cp.revoked_at is null
       and (cp.expires_at is null or cp.expires_at > now())
  ) s
$$;

create or replace function public.can_view_member(p_member uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.member_access_level(p_member) >= 1 $$;

create or replace function public.can_edit_member(p_member uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.member_access_level(p_member) >= 2 $$;

create or replace function public.can_manage_member(p_member uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.member_access_level(p_member) >= 3 $$;

create or replace function public.is_member_owner(p_member uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select public.member_access_level(p_member) >= 4 $$;

-- Owner of a family member (used by triggers/edge functions)
create or replace function public.member_owner(p_member uuid)
returns uuid language sql stable security definer set search_path = public
as $$ select owner_id from public.family_members where id = p_member $$;

-- ------------------------------------------------------------------------------------------
-- New-user bootstrap: profile, "self" family member and default notification preferences
-- are created in 0008 (handle_new_user) once all tables exist.
-- ------------------------------------------------------------------------------------------
