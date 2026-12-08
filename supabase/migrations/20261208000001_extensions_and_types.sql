-- MediBox — 0001: extensions, enum types and shared helpers
-- All migrations are idempotent-safe for a fresh database and must be applied in order.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

-- ---------------------------------------------------------------- enums
create type public.app_role as enum ('super_admin', 'admin', 'content_manager', 'medical_reviewer', 'support_staff');
create type public.relationship_type as enum (
  'self', 'spouse', 'father', 'mother', 'son', 'daughter', 'brother', 'sister',
  'grandfather', 'grandmother', 'grandson', 'granddaughter', 'other'
);
create type public.sex_type as enum ('male', 'female', 'other', 'unspecified');
create type public.blood_group as enum ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-');
create type public.caregiver_access_level as enum ('viewer', 'editor', 'manager');
create type public.invite_status as enum ('pending', 'accepted', 'declined', 'revoked');
create type public.record_type as enum ('prescription', 'lab_report', 'imaging', 'discharge_summary', 'vaccination', 'invoice', 'other');
create type public.medication_status as enum ('active', 'paused', 'completed', 'discontinued');
create type public.dose_status as enum ('taken', 'skipped', 'missed');
create type public.schedule_frequency as enum ('daily', 'specific_days', 'interval', 'as_needed');
create type public.metric_type as enum ('weight', 'height', 'blood_pressure', 'blood_glucose', 'heart_rate', 'spo2', 'temperature');
create type public.allergy_severity as enum ('mild', 'moderate', 'severe', 'life_threatening');
create type public.allergen_type as enum ('drug', 'food', 'environmental', 'other');
create type public.condition_kind as enum ('chronic', 'past_illness', 'surgery', 'injury', 'other');
create type public.facility_type as enum ('government_hospital', 'private_hospital', 'clinic', 'diagnostic_center', 'emergency');
create type public.article_status as enum ('draft', 'in_review', 'approved', 'published', 'archived');
create type public.blood_request_status as enum ('open', 'fulfilled', 'cancelled', 'expired');
create type public.moderation_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.expense_category as enum ('medicine', 'doctor_fee', 'hospital', 'diagnostic', 'other');
create type public.extraction_status as enum ('pending', 'processing', 'needs_review', 'confirmed', 'failed');
create type public.notification_type as enum (
  'medication_reminder', 'appointment_reminder', 'refill_reminder', 'follow_up',
  'caregiver_alert', 'record_reminder', 'blood_request', 'system'
);
create type public.lab_flag as enum ('low', 'normal', 'high', 'critical_low', 'critical_high', 'unknown');
create type public.appointment_status as enum ('scheduled', 'completed', 'cancelled', 'missed');
create type public.complaint_status as enum ('open', 'in_progress', 'resolved', 'closed');
create type public.account_status as enum ('active', 'suspended');
create type public.app_language as enum ('bn', 'en');

-- ---------------------------------------------------------------- helpers
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Safe text → uuid cast (returns null instead of raising). Used by storage policies.
create or replace function public.try_uuid(p text)
returns uuid
language plpgsql
immutable
as $$
begin
  return p::uuid;
exception when others then
  return null;
end;
$$;

-- Random URL-safe token (hex) and its SHA-256 hash. Only hashes are stored.
create or replace function public.random_token(p_bytes int default 24)
returns text
language sql
volatile
set search_path = public, extensions
as $$ select encode(extensions.gen_random_bytes(p_bytes), 'hex') $$;

create or replace function public.hash_token(p_token text)
returns text
language sql
immutable
set search_path = public, extensions
as $$ select encode(extensions.digest(p_token, 'sha256'), 'hex') $$;
