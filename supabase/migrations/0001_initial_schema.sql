-- Employee Task Management System - Initial Supabase Schema & RLS
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

create schema if not exists private;

-- Priority enum in exact required order: Major, Complex, Standard, Routine
do $$
begin
  if not exists (select 1 from pg_type where typname = 'task_priority' and typnamespace = 'public'::regnamespace) then
    create type public.task_priority as enum ('Major', 'Complex', 'Standard', 'Routine');
  end if;
end $$;

-- Shared updated_at trigger function (in private schema)
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Managers table (links auth.users to active manager authorization)
create table if not exists public.managers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists managers_set_updated_at on public.managers;
create trigger managers_set_updated_at
  before update on public.managers
  for each row execute function private.set_updated_at();

-- Helper in private schema (not exposed to PostgREST) to check active manager status without RLS recursion
create or replace function private.is_active_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.managers
    where user_id = (select auth.uid())
      and is_active = true
  );
$$;

revoke execute on function private.is_active_manager() from PUBLIC, anon;
grant execute on function private.is_active_manager() to authenticated;

-- Bootstrap the first authenticated user as active manager;
-- subsequent signups default to inactive until approved by an active manager.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_active_manager boolean;
begin
  -- Serialize bootstrap check to prevent race conditions on concurrent signups
  perform pg_advisory_xact_lock(hashtext('public.managers_bootstrap_lock'));

  select exists(
    select 1 from public.managers where is_active = true
  ) into has_active_manager;

  insert into public.managers (user_id, email, full_name, is_active)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    not has_active_manager
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Designers / Employees table (manageable by managers)
create table if not exists public.designers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 1),
  role text not null default 'Designer',
  email text,
  color_token text not null default 'indigo' check (color_token in ('indigo', 'sky', 'emerald', 'amber', 'rose', 'violet')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists designers_active_name_idx
  on public.designers (is_active, name);

drop trigger if exists designers_set_updated_at on public.designers;
create trigger designers_set_updated_at
  before update on public.designers
  for each row execute function private.set_updated_at();

-- Tasks table
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  assigned_date date not null default current_date,
  designer_id uuid not null references public.designers(id) on delete restrict,
  description text not null check (char_length(trim(description)) >= 1),
  priority public.task_priority not null default 'Standard',
  is_completed boolean not null default false,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  external_idempotency_key uuid not null unique default gen_random_uuid(),
  external_sync_status text not null default 'pending'
    check (external_sync_status in ('pending', 'synced', 'failed', 'not_configured')),
  external_task_id text,
  external_sync_error text,
  external_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists tasks_designer_id_idx on public.tasks (designer_id);
create index if not exists tasks_created_by_idx on public.tasks (created_by);
create index if not exists tasks_assigned_date_idx on public.tasks (assigned_date desc, created_at desc);
create index if not exists tasks_status_priority_idx on public.tasks (is_completed, priority);

drop trigger if exists tasks_set_updated_at on public.tasks;
create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function private.set_updated_at();

-- Integration configuration (kept separate from core task CRUD)
create table if not exists public.integration_configs (
  id text primary key default 'company_website' check (id = 'company_website'),
  mode text not null default 'unconfigured' check (mode in ('unconfigured', 'rest_api', 'browser_workflow')),
  is_enabled boolean not null default false,
  target_url text,
  http_method text not null default 'POST' check (http_method in ('POST', 'PUT')),
  auth_type text not null default 'none' check (auth_type in ('none', 'bearer', 'api_key_header', 'basic', 'custom_header')),
  auth_header_name text not null default 'Authorization',
  auth_secret text,
  field_mapping jsonb not null default '{"date": "date", "designer": "designer", "description": "description", "priority": "priority", "idempotencyKey": "idempotencyKey"}'::jsonb,
  workflow_selectors jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists integration_configs_set_updated_at on public.integration_configs;
create trigger integration_configs_set_updated_at
  before update on public.integration_configs
  for each row execute function private.set_updated_at();

insert into public.integration_configs (id, mode, is_enabled)
values ('company_website', 'unconfigured', false)
on conflict (id) do nothing;

-- Integration delivery logs (create-only audit & deduplication)
create table if not exists public.integration_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  idempotency_key uuid not null,
  adapter_mode text not null,
  status text not null check (status in ('synced', 'failed', 'not_configured', 'duplicate_prevented')),
  external_task_id text,
  request_summary jsonb not null default '{}'::jsonb,
  response_status integer,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists integration_logs_task_id_idx
  on public.integration_logs (task_id, created_at desc);

create index if not exists integration_logs_idempotency_idx
  on public.integration_logs (idempotency_key);

-- Database-level guarantee: at most ONE successful creation per task idempotency key
create unique index if not exists integration_logs_one_success_per_key_idx
  on public.integration_logs (idempotency_key)
  where (status = 'synced');

-- Explicit grants: revoke anon, grant authenticated
revoke all on public.managers from anon;
revoke all on public.designers from anon;
revoke all on public.tasks from anon;
revoke all on public.integration_configs from anon;
revoke all on public.integration_logs from anon;

grant select, update on public.managers to authenticated;
grant select, insert, update, delete on public.designers to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select, insert, update on public.integration_configs to authenticated;
grant select, insert on public.integration_logs to authenticated;

-- Enable Row Level Security on every exposed table
alter table public.managers enable row level security;
alter table public.designers enable row level security;
alter table public.tasks enable row level security;
alter table public.integration_configs enable row level security;
alter table public.integration_logs enable row level security;

-- Managers policies
drop policy if exists "Managers can view own profile or active managers can list managers" on public.managers;
create policy "Managers can view own profile or active managers can list managers"
  on public.managers for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_active_manager())
  );

drop policy if exists "Active managers can update manager activation status" on public.managers;
create policy "Active managers can update manager activation status"
  on public.managers for update
  to authenticated
  using ((select private.is_active_manager()))
  with check ((select private.is_active_manager()));

-- Designers policies (active managers only)
drop policy if exists "Active managers can view designers" on public.designers;
create policy "Active managers can view designers"
  on public.designers for select
  to authenticated
  using ((select private.is_active_manager()));

drop policy if exists "Active managers can create designers" on public.designers;
create policy "Active managers can create designers"
  on public.designers for insert
  to authenticated
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can update designers" on public.designers;
create policy "Active managers can update designers"
  on public.designers for update
  to authenticated
  using ((select private.is_active_manager()))
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can delete designers" on public.designers;
create policy "Active managers can delete designers"
  on public.designers for delete
  to authenticated
  using ((select private.is_active_manager()));

-- Tasks policies (active managers only)
drop policy if exists "Active managers can view tasks" on public.tasks;
create policy "Active managers can view tasks"
  on public.tasks for select
  to authenticated
  using ((select private.is_active_manager()));

drop policy if exists "Active managers can create tasks" on public.tasks;
create policy "Active managers can create tasks"
  on public.tasks for insert
  to authenticated
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can update tasks" on public.tasks;
create policy "Active managers can update tasks"
  on public.tasks for update
  to authenticated
  using ((select private.is_active_manager()))
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can delete tasks" on public.tasks;
create policy "Active managers can delete tasks"
  on public.tasks for delete
  to authenticated
  using ((select private.is_active_manager()));

-- Integration config policies (active managers only)
drop policy if exists "Active managers can view integration config" on public.integration_configs;
create policy "Active managers can view integration config"
  on public.integration_configs for select
  to authenticated
  using ((select private.is_active_manager()));

drop policy if exists "Active managers can insert integration config" on public.integration_configs;
create policy "Active managers can insert integration config"
  on public.integration_configs for insert
  to authenticated
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can update integration config" on public.integration_configs;
create policy "Active managers can update integration config"
  on public.integration_configs for update
  to authenticated
  using ((select private.is_active_manager()))
  with check ((select private.is_active_manager()));

-- Integration logs policies (active managers only)
drop policy if exists "Active managers can view integration logs" on public.integration_logs;
create policy "Active managers can view integration logs"
  on public.integration_logs for select
  to authenticated
  using ((select private.is_active_manager()));

drop policy if exists "Active managers can insert integration logs" on public.integration_logs;
create policy "Active managers can insert integration logs"
  on public.integration_logs for insert
  to authenticated
  with check ((select private.is_active_manager()));
