-- DesignFlow - Separate teams
-- Run AFTER 0013_erp_requests.sql in the Supabase SQL Editor, and BEFORE deploying
-- the app version that uses it. BACK UP THE DATABASE FIRST.
--
-- Each lead sees and changes only their own team's data; this is enforced here, in
-- the database, not just in the app. One owner approves leads and creates teams, but
-- has no access to other teams' work. All existing data goes into one first team.
-- Runs as a single transaction: if anything fails, nothing is changed. Safe to re-run.

begin;

-- ---------------------------------------------------------------------------
-- 1. Teams, and which team each lead belongs to
-- ---------------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index if not exists teams_name_key on public.teams (lower(trim(name)));

alter table public.managers
  add column if not exists team_id uuid references public.teams(id) on delete restrict,
  add column if not exists is_owner boolean not null default false;
create unique index if not exists managers_single_owner_idx
  on public.managers (is_owner) where is_owner;

-- The signed-in lead's team; null unless they are approved.
create or replace function private.current_team_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select team_id from public.managers
  where user_id = (select auth.uid()) and is_active = true;
$$;

create or replace function private.is_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.managers
    where user_id = (select auth.uid()) and is_active = true and is_owner = true
  );
$$;

revoke execute on function private.current_team_id() from PUBLIC, anon;
revoke execute on function private.is_owner() from PUBLIC, anon;
grant execute on function private.current_team_id() to authenticated;
grant execute on function private.is_owner() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Put all existing data into the first team
-- ---------------------------------------------------------------------------
do $$
declare
  v_team uuid;
  v_table text;
begin
  select id into v_team from public.teams order by created_at, id limit 1;
  if v_team is null then
    insert into public.teams (name) values ('Design Team') returning id into v_team;
  end if;

  -- First run only: the longest-standing active manager becomes the owner, and
  -- every currently active manager stays with the existing data.
  if not exists (select 1 from public.managers where is_owner) then
    update public.managers set is_owner = true
     where user_id = (
       select user_id from public.managers where is_active order by created_at, user_id limit 1
     );
    update public.managers set team_id = v_team where is_active and team_id is null;
  end if;

  -- A constant default fills existing rows without touching their updated_at or
  -- firing triggers; new rows then default to the signed-in lead's team.
  foreach v_table in array array['designers', 'tasks', 'task_review_events', 'performance_settings'] loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = v_table and column_name = 'team_id'
    ) then
      execute format(
        'alter table public.%I add column team_id uuid not null default %L references public.teams(id) on delete restrict',
        v_table, v_team
      );
    end if;
    execute format(
      'alter table public.%I alter column team_id set default private.current_team_id()', v_table
    );
  end loop;
end $$;

create index if not exists designers_team_idx on public.designers (team_id, is_active, name);
create index if not exists tasks_team_idx on public.tasks (team_id, assigned_date desc);
create index if not exists task_review_events_team_idx
  on public.task_review_events (team_id, occurred_at desc);

-- A task can only be assigned to someone in its own team. This replaces the old
-- single-column key, so the API still sees exactly one link between the tables.
create unique index if not exists designers_id_team_key on public.designers (id, team_id);
alter table public.tasks drop constraint if exists tasks_designer_id_fkey;
alter table public.tasks drop constraint if exists tasks_designer_team_fkey;
alter table public.tasks
  add constraint tasks_designer_team_fkey
  foreign key (designer_id, team_id) references public.designers (id, team_id) on delete restrict;

-- One row of scoring settings per team instead of one for everybody.
alter table public.performance_settings drop constraint if exists performance_settings_pkey;
alter table public.performance_settings add primary key (team_id);

-- ---------------------------------------------------------------------------
-- 3. Access rules
-- ---------------------------------------------------------------------------
revoke all on public.teams from anon, authenticated;
grant select on public.teams to authenticated;
grant insert (name), update (name) on public.teams to authenticated;
alter table public.teams enable row level security;

drop policy if exists "Leads can view their own team; the owner can list teams" on public.teams;
create policy "Leads can view their own team; the owner can list teams"
  on public.teams for select to authenticated
  using (id = (select private.current_team_id()) or (select private.is_owner()));
drop policy if exists "The owner can create teams" on public.teams;
create policy "The owner can create teams"
  on public.teams for insert to authenticated
  with check ((select private.is_owner()));
drop policy if exists "The owner can rename teams" on public.teams;
create policy "The owner can rename teams"
  on public.teams for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- Managers: only the owner approves or moves leads. Nobody can change who the owner is.
revoke update on public.managers from authenticated;
grant update (is_active, team_id) on public.managers to authenticated;
drop policy if exists "Managers can view own profile or active managers can list managers" on public.managers;
drop policy if exists "Active managers can update manager activation status" on public.managers;
drop policy if exists "Leads can view their own account; the owner can list accounts" on public.managers;
create policy "Leads can view their own account; the owner can list accounts"
  on public.managers for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_owner()));
drop policy if exists "The owner can approve and place other accounts" on public.managers;
create policy "The owner can approve and place other accounts"
  on public.managers for update to authenticated
  using ((select private.is_owner()) and user_id <> (select auth.uid()))
  with check ((select private.is_owner()) and user_id <> (select auth.uid())
    and (not is_active or team_id is not null));

drop policy if exists "Active managers can view designers" on public.designers;
drop policy if exists "Active managers can create designers" on public.designers;
drop policy if exists "Active managers can update designers" on public.designers;
drop policy if exists "Active managers can delete designers" on public.designers;
drop policy if exists "Team leads can view their team's designers" on public.designers;
create policy "Team leads can view their team's designers"
  on public.designers for select to authenticated
  using (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can create their team's designers" on public.designers;
create policy "Team leads can create their team's designers"
  on public.designers for insert to authenticated
  with check (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can update their team's designers" on public.designers;
create policy "Team leads can update their team's designers"
  on public.designers for update to authenticated
  using (team_id = (select private.current_team_id()))
  with check (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can delete their team's designers" on public.designers;
create policy "Team leads can delete their team's designers"
  on public.designers for delete to authenticated
  using (team_id = (select private.current_team_id()));

drop policy if exists "Active managers can view tasks" on public.tasks;
drop policy if exists "Active managers can create tasks" on public.tasks;
drop policy if exists "Active managers can update tasks" on public.tasks;
drop policy if exists "Active managers can delete tasks" on public.tasks;
drop policy if exists "Team leads can view their team's tasks" on public.tasks;
create policy "Team leads can view their team's tasks"
  on public.tasks for select to authenticated
  using (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can create their team's tasks" on public.tasks;
create policy "Team leads can create their team's tasks"
  on public.tasks for insert to authenticated
  with check (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can update their team's tasks" on public.tasks;
create policy "Team leads can update their team's tasks"
  on public.tasks for update to authenticated
  using (team_id = (select private.current_team_id()))
  with check (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can delete their team's tasks" on public.tasks;
create policy "Team leads can delete their team's tasks"
  on public.tasks for delete to authenticated
  using (team_id = (select private.current_team_id()));

drop policy if exists "Active managers can view review history" on public.task_review_events;
drop policy if exists "Team leads can view their team's review history" on public.task_review_events;
create policy "Team leads can view their team's review history"
  on public.task_review_events for select to authenticated
  using (team_id = (select private.current_team_id()));

drop policy if exists "Active managers can view performance settings" on public.performance_settings;
drop policy if exists "Active managers can insert performance settings" on public.performance_settings;
drop policy if exists "Active managers can update performance settings" on public.performance_settings;
drop policy if exists "Team leads can view their team's performance_settings" on public.performance_settings;
create policy "Team leads can view their team's performance_settings"
  on public.performance_settings for select to authenticated
  using (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can create their team's performance_settings" on public.performance_settings;
create policy "Team leads can create their team's performance_settings"
  on public.performance_settings for insert to authenticated
  with check (team_id = (select private.current_team_id()));
drop policy if exists "Team leads can update their team's performance_settings" on public.performance_settings;
create policy "Team leads can update their team's performance_settings"
  on public.performance_settings for update to authenticated
  using (team_id = (select private.current_team_id()))
  with check (team_id = (select private.current_team_id()));

-- Logs follow their task, whose own rules already apply inside this check.
drop policy if exists "Active managers can view integration logs" on public.integration_logs;
drop policy if exists "Active managers can insert integration logs" on public.integration_logs;
drop policy if exists "Team leads can view their team's integration logs" on public.integration_logs;
create policy "Team leads can view their team's integration logs"
  on public.integration_logs for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id and t.team_id = (select private.current_team_id())));
drop policy if exists "Team leads can add their team's integration logs" on public.integration_logs;
create policy "Team leads can add their team's integration logs"
  on public.integration_logs for insert to authenticated
  with check (exists (select 1 from public.tasks t where t.id = task_id and t.team_id = (select private.current_team_id())));

-- Unused legacy settings; shared by everyone, so only the owner may touch them.
drop policy if exists "Active managers can view integration config" on public.integration_configs;
drop policy if exists "Active managers can insert integration config" on public.integration_configs;
drop policy if exists "Active managers can update integration config" on public.integration_configs;
drop policy if exists "The owner can view integration config" on public.integration_configs;
create policy "The owner can view integration config"
  on public.integration_configs for select to authenticated
  using ((select private.is_owner()));
drop policy if exists "The owner can insert integration config" on public.integration_configs;
create policy "The owner can insert integration config"
  on public.integration_configs for insert to authenticated
  with check ((select private.is_owner()));
drop policy if exists "The owner can update integration config" on public.integration_configs;
create policy "The owner can update integration config"
  on public.integration_configs for update to authenticated
  using ((select private.is_owner()))
  with check ((select private.is_owner()));

-- ---------------------------------------------------------------------------
-- 4. New accounts: the first becomes the owner with a team of their own
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_active_manager boolean;
  is_member_email boolean;
  v_team uuid;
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
  ) into is_member_email;

  -- Accounts whose email belongs to a team member get the read-only view only.
  if has_active_manager and is_member_email then
    return new;
  end if;

  if not has_active_manager then
    select id into v_team from public.teams order by created_at, id limit 1;
    if v_team is null then
      insert into public.teams (name) values ('Design Team') returning id into v_team;
    end if;
  end if;

  insert into public.managers (user_id, email, full_name, is_active, is_owner, team_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    not has_active_manager,
    not has_active_manager and not exists (select 1 from public.managers where is_owner),
    v_team
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Review functions: these bypass the rules above, so each one now checks
--    that the task belongs to the signed-in lead's team.
-- ---------------------------------------------------------------------------
create or replace function public.submit_task_work(
  p_task_id uuid,
  p_notes text default null,
  p_submitted_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_designer_name text;
  v_at timestamptz := coalesce(p_submitted_at, now());
  v_round integer;
  v_event_id uuid;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can record submissions.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  if v_task.review_status = 'approved' then
    raise exception 'This task is already approved. Reopen it before recording a new submission.';
  end if;
  if v_task.review_status = 'submitted' then
    raise exception 'Submission round % is still awaiting review. Review it before recording another submission.', v_task.submission_count;
  end if;
  if v_at > now() + interval '5 minutes' then
    raise exception 'Submission date cannot be in the future.';
  end if;
  if v_task.last_reviewed_at is not null and v_at < v_task.last_reviewed_at then
    raise exception 'A resubmission cannot be dated before the previous review (%).', to_char(v_task.last_reviewed_at, 'YYYY-MM-DD HH24:MI');
  end if;

  select name into v_designer_name from public.designers where id = v_task.designer_id;
  v_round := v_task.submission_count + 1;

  insert into public.task_review_events (
    task_id, designer_id, designer_name, task_description, task_priority,
    event_type, round_number, feedback, submitted_at, occurred_at,
    actor_id, actor_name
  ) values (
    v_task.id, v_task.designer_id, coalesce(v_designer_name, ''), v_task.description, v_task.priority,
    'submission', v_round, nullif(trim(coalesce(p_notes, '')), ''), v_at, v_at,
    (select auth.uid()), private.current_actor_name()
  )
  returning id into v_event_id;

  perform set_config('app.review_write', 'on', true);
  update public.tasks
     set review_status = 'submitted',
         submission_count = v_round,
         last_submitted_at = v_at
   where id = v_task.id;
  perform set_config('app.review_write', '', true);

  return v_event_id;
end;
$$;

create or replace function public.review_task(
  p_task_id uuid,
  p_decision text,
  p_feedback text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_settings public.performance_settings%rowtype;
  v_designer_name text;
  v_feedback text := nullif(trim(coalesce(p_feedback, '')), '');
  v_submitted_at timestamptz;
  v_review_no integer;
  v_revision_no integer;
  v_chargeable integer;
  v_is_first boolean;
  v_bonus numeric(10, 2) := 0;
  v_deduction numeric(10, 2) := 0;
  v_event_id uuid;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can review work.' using errcode = '42501';
  end if;

  if p_decision not in ('approved', 'revision_required') then
    raise exception 'Decision must be "approved" or "revision_required".' using errcode = '22023';
  end if;
  if p_decision = 'revision_required' and v_feedback is null then
    raise exception 'Feedback is required when requesting a revision.' using errcode = '22023';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  if v_task.review_status = 'approved' then
    raise exception 'This task is already approved. Reopen it before recording another review.';
  end if;
  if v_task.review_status <> 'submitted' then
    raise exception 'There is no pending submission to review. Record the team member''s submission first.';
  end if;

  insert into public.performance_settings (team_id) values (v_task.team_id)
  on conflict (team_id) do nothing;
  select * into v_settings from public.performance_settings where team_id = v_task.team_id;

  select submitted_at into v_submitted_at
    from public.task_review_events
   where task_id = v_task.id
     and event_type = 'submission'
     and round_number = v_task.submission_count;

  select name into v_designer_name from public.designers where id = v_task.designer_id;

  v_review_no := v_task.review_count + 1;
  -- First submission = the very first round, never reviewed, never reopened.
  v_is_first := v_task.submission_count = 1
                and v_task.review_count = 0
                and v_task.reopen_count = 0;

  perform set_config('app.review_write', 'on', true);

  if p_decision = 'approved' then
    if v_is_first and not v_task.first_submission_bonus_awarded then
      v_bonus := v_settings.first_submission_bonus;
    end if;

    update public.tasks
       set review_status = 'approved',
           review_count = v_review_no,
           approved_at = now(),
           last_reviewed_at = now(),
           first_submission_approved = case when v_is_first then true
                                            else coalesce(first_submission_approved, false) end,
           first_submission_bonus_awarded = first_submission_bonus_awarded or v_is_first,
           bonus_points = bonus_points + v_bonus
     where id = v_task.id;
  else
    v_revision_no := v_task.revision_count + 1;
    v_chargeable := v_revision_no - v_settings.free_revisions;

    if v_chargeable > 0 then
      if v_settings.deduction_mode = 'escalating' then
        v_deduction := v_settings.revision_deduction * v_chargeable;
      else
        v_deduction := v_settings.revision_deduction;
      end if;

      if v_settings.max_deduction_per_task is not null then
        v_deduction := greatest(0, least(v_deduction, v_settings.max_deduction_per_task - v_task.deduction_points));
      end if;
    end if;

    update public.tasks
       set review_status = 'revision_required',
           review_count = v_review_no,
           revision_count = v_revision_no,
           last_reviewed_at = now(),
           first_submission_approved = case when v_is_first then false
                                            else first_submission_approved end,
           deduction_points = deduction_points + v_deduction
     where id = v_task.id;
  end if;

  perform set_config('app.review_write', '', true);

  insert into public.task_review_events (
    task_id, designer_id, designer_name, task_description, task_priority,
    event_type, round_number, review_number, revision_number, is_first_submission,
    feedback, submitted_at, occurred_at, bonus_points, deduction_points,
    settings_snapshot, actor_id, actor_name
  ) values (
    v_task.id, v_task.designer_id, coalesce(v_designer_name, ''), v_task.description, v_task.priority,
    p_decision, v_task.submission_count, v_review_no, v_revision_no, v_is_first,
    v_feedback, v_submitted_at, now(), v_bonus, v_deduction,
    jsonb_build_object(
      'first_submission_bonus', v_settings.first_submission_bonus,
      'revision_deduction', v_settings.revision_deduction,
      'deduction_mode', v_settings.deduction_mode,
      'free_revisions', v_settings.free_revisions,
      'max_deduction_per_task', v_settings.max_deduction_per_task
    ),
    (select auth.uid()), private.current_actor_name()
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

create or replace function public.reopen_task_review(
  p_task_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_designer_name text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_event_id uuid;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can reopen tasks.' using errcode = '42501';
  end if;
  if v_reason is null then
    raise exception 'Please give a reason for reopening this task.' using errcode = '22023';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;
  if v_task.review_status <> 'approved' then
    raise exception 'Only approved tasks can be reopened.';
  end if;

  select name into v_designer_name from public.designers where id = v_task.designer_id;

  insert into public.task_review_events (
    task_id, designer_id, designer_name, task_description, task_priority,
    event_type, round_number, feedback, occurred_at, actor_id, actor_name
  ) values (
    v_task.id, v_task.designer_id, coalesce(v_designer_name, ''), v_task.description, v_task.priority,
    'reopened', v_task.submission_count, v_reason, now(),
    (select auth.uid()), private.current_actor_name()
  )
  returning id into v_event_id;

  perform set_config('app.review_write', 'on', true);
  update public.tasks
     set review_status = 'reopened',
         reopen_count = reopen_count + 1,
         approved_at = null
   where id = v_task.id;
  perform set_config('app.review_write', '', true);

  return v_event_id;
end;
$$;

create or replace function public.update_task_review_event(
  p_task_id uuid,
  p_event_id uuid,
  p_feedback text default null,
  p_submitted_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_event public.task_review_events%rowtype;
  v_feedback text := nullif(trim(coalesce(p_feedback, '')), '');
  v_submitted_at timestamptz;
  v_rank integer;
  v_prev_at timestamptz;
  v_next_at timestamptz;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can edit review records.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_event
    from public.task_review_events
   where id = p_event_id
     and task_id = p_task_id
     for update;

  if not found then
    raise exception 'Review record not found.' using errcode = 'P0002';
  end if;

  if v_event.event_type = 'revision_required' and v_feedback is null then
    raise exception 'Feedback is required when requesting a revision.' using errcode = '22023';
  end if;

  if v_event.event_type = 'reopened' and v_feedback is null then
    raise exception 'Please give a reason for reopening this task.' using errcode = '22023';
  end if;

  perform set_config('app.review_write', 'on', true);

  if v_event.event_type = 'submission' then
    v_submitted_at := coalesce(p_submitted_at, v_event.submitted_at, v_event.occurred_at);

    if p_submitted_at is not null then
      if v_submitted_at > now() + interval '5 minutes' then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be in the future.' using errcode = '22023';
      end if;

      v_rank := private.review_event_rank(v_event.round_number, v_event.event_type);

      select occurred_at
        into v_prev_at
        from public.task_review_events
       where task_id = p_task_id
         and private.review_event_rank(round_number, event_type) < v_rank
       order by private.review_event_rank(round_number, event_type) desc
       limit 1;

      if v_prev_at is not null and v_submitted_at < v_prev_at then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be earlier than the previous event (%).',
          to_char(v_prev_at, 'YYYY-MM-DD HH24:MI') using errcode = '22023';
      end if;

      select occurred_at
        into v_next_at
        from public.task_review_events
       where task_id = p_task_id
         and private.review_event_rank(round_number, event_type) > v_rank
       order by private.review_event_rank(round_number, event_type) asc
       limit 1;

      if v_next_at is not null and v_submitted_at > v_next_at then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be later than the next recorded event (%).',
          to_char(v_next_at, 'YYYY-MM-DD HH24:MI') using errcode = '22023';
      end if;
    end if;

    update public.task_review_events
       set feedback = v_feedback,
           submitted_at = v_submitted_at,
           occurred_at = v_submitted_at
     where id = v_event.id;

    -- Keep the matching round review snapshot in sync
    if p_submitted_at is not null then
      update public.task_review_events
         set submitted_at = v_submitted_at
       where task_id = p_task_id
         and round_number = v_event.round_number
         and event_type in ('approved', 'revision_required');
    end if;

    perform private.recompute_task_review_summary(p_task_id);
  else
    update public.task_review_events
       set feedback = v_feedback
     where id = v_event.id;
  end if;

  perform set_config('app.review_write', '', true);
  return v_event.id;
end;
$$;

create or replace function public.undo_last_task_review_event(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_latest public.task_review_events%rowtype;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can undo review actions.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_latest
    from public.task_review_events
   where task_id = p_task_id
   order by private.review_event_rank(round_number, event_type) desc,
            created_at desc,
            id desc
   limit 1
   for update;

  if not found then
    raise exception 'There are no review actions to undo for this task.' using errcode = 'P0002';
  end if;

  perform set_config('app.review_write', 'on', true);
  delete from public.task_review_events where id = v_latest.id;
  perform private.recompute_task_review_summary(p_task_id);
  perform set_config('app.review_write', '', true);

  return jsonb_build_object(
    'deleted_id', v_latest.id,
    'event_type', v_latest.event_type,
    'round_number', v_latest.round_number
  );
end;
$$;

create or replace function public.delete_task_review_event(
  p_task_id uuid,
  p_event_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_event public.task_review_events%rowtype;
  v_target_rank integer;
  v_deleted_count integer;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can delete review records.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks
   where id = p_task_id and team_id = private.current_team_id()
   for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_event
    from public.task_review_events
   where id = p_event_id
     and task_id = p_task_id
     for update;

  if not found then
    raise exception 'Review record not found.' using errcode = 'P0002';
  end if;

  v_target_rank := private.review_event_rank(v_event.round_number, v_event.event_type);

  perform set_config('app.review_write', 'on', true);
  delete from public.task_review_events
   where task_id = p_task_id
     and (
       private.review_event_rank(round_number, event_type) > v_target_rank
       or id = v_event.id
     );
  get diagnostics v_deleted_count = row_count;

  perform private.recompute_task_review_summary(p_task_id);
  perform set_config('app.review_write', '', true);

  return jsonb_build_object(
    'deleted_count', v_deleted_count,
    'event_type', v_event.event_type,
    'round_number', v_event.round_number
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. A page lock code per team, set by its lead
-- ---------------------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;

-- In the private schema: no signed-in user can read it, hashed or not.
create table if not exists private.team_page_locks (
  team_id uuid primary key references public.teams(id) on delete cascade,
  code_hash text not null,
  updated_at timestamptz not null default now()
);

alter table private.team_page_locks enable row level security;

-- Proof that this user entered the current code. Changing the code voids it.
create or replace function private.page_lock_token(p_code_hash text)
returns text
language sql
stable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_code_hash || ':' || (select auth.uid())::text, 'UTF8')), 'hex');
$$;
revoke execute on function private.page_lock_token(text) from PUBLIC, anon, authenticated;

create or replace function public.set_page_lock_code(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team uuid := private.current_team_id();
begin
  if v_team is null then
    raise exception 'Only approved team leads can set a code.' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[0-9]{6,12}$' then
    raise exception 'The code must be 6 to 12 digits.' using errcode = '22023';
  end if;
  insert into private.team_page_locks (team_id, code_hash)
  values (v_team, extensions.crypt(p_code, extensions.gen_salt('bf', 10)))
  on conflict (team_id) do update set code_hash = excluded.code_hash, updated_at = now();
end;
$$;

-- Returns a token when the code is right, otherwise null.
create or replace function public.unlock_pages(p_code text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select private.page_lock_token(code_hash)
  from private.team_page_locks
  where team_id = private.current_team_id()
    and code_hash = extensions.crypt(p_code, code_hash);
$$;

-- 'none' (no code set), 'locked' or 'unlocked'.
create or replace function public.page_lock_state(p_token text default null)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when private.page_lock_token(code_hash) = p_token then 'unlocked' else 'locked' end
    from private.team_page_locks
    where team_id = private.current_team_id()
  ), 'none');
$$;

-- For a lead who forgot their code: the owner removes it, never sees it.
create or replace function public.clear_team_page_lock(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'Only the owner can do this.' using errcode = '42501';
  end if;
  delete from private.team_page_locks where team_id = p_team_id;
end;
$$;

revoke execute on function public.set_page_lock_code(text) from PUBLIC, anon;
revoke execute on function public.unlock_pages(text) from PUBLIC, anon;
revoke execute on function public.page_lock_state(text) from PUBLIC, anon;
revoke execute on function public.clear_team_page_lock(uuid) from PUBLIC, anon;
grant execute on function public.set_page_lock_code(text) to authenticated;
grant execute on function public.unlock_pages(text) to authenticated;
grant execute on function public.page_lock_state(text) to authenticated;
grant execute on function public.clear_team_page_lock(uuid) to authenticated;

commit;

notify pgrst, 'reload schema';
