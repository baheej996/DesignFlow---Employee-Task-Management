-- DesignFlow - Designer self-view (read-only)
-- Additive migration: run AFTER 0004_task_item_count.sql in the Supabase SQL Editor.
-- Lets a designer sign in with the email address saved on their designer profile
-- and see ONLY their own tasks and review feedback. Designers get no write access.
-- Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Resolve the signed-in user's designer profile
-- ---------------------------------------------------------------------------
-- Matches the auth user's email (case-insensitive) to an ACTIVE designer.
-- The email must be confirmed, so nobody can claim a designer's email by
-- signing up with it unverified.
create or replace function private.current_designer_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.designers d
  join auth.users u on u.id = (select auth.uid())
  where d.is_active = true
    and d.email is not null
    and trim(d.email) <> ''
    and lower(trim(d.email)) = lower(u.email)
    and u.email_confirmed_at is not null
  order by d.created_at asc
  limit 1;
$$;

revoke execute on function private.current_designer_id() from PUBLIC, anon;
grant execute on function private.current_designer_id() to authenticated;

create index if not exists designers_email_lower_idx
  on public.designers (lower(trim(email)))
  where email is not null;

-- ---------------------------------------------------------------------------
-- 2. Read-only policies for designers (OR-ed with the manager policies)
-- ---------------------------------------------------------------------------
drop policy if exists "Designers can view own profile" on public.designers;
create policy "Designers can view own profile"
  on public.designers for select
  to authenticated
  using (id = (select private.current_designer_id()));

drop policy if exists "Designers can view own tasks" on public.tasks;
create policy "Designers can view own tasks"
  on public.tasks for select
  to authenticated
  using (designer_id = (select private.current_designer_id()));

drop policy if exists "Designers can view own review history" on public.task_review_events;
create policy "Designers can view own review history"
  on public.task_review_events for select
  to authenticated
  using (designer_id = (select private.current_designer_id()));

-- ---------------------------------------------------------------------------
-- 3. Designer sign-ups should not appear as pending manager requests
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_active_manager boolean;
  is_designer_email boolean;
begin
  -- Serialize bootstrap check to prevent race conditions on concurrent signups
  perform pg_advisory_xact_lock(hashtext('public.managers_bootstrap_lock'));

  select exists(
    select 1 from public.managers where is_active = true
  ) into has_active_manager;

  select exists(
    select 1 from public.designers
    where email is not null
      and trim(email) <> ''
      and lower(trim(email)) = lower(coalesce(new.email, ''))
  ) into is_designer_email;

  -- The very first user always becomes the bootstrap manager. After that,
  -- accounts whose email belongs to a designer get the designer view only.
  if has_active_manager and is_designer_email then
    return new;
  end if;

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

notify pgrst, 'reload schema';
