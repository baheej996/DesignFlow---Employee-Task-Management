-- DesignFlow - Review Management System
-- Additive migration: run AFTER 0001_initial_schema.sql in the Supabase SQL Editor.
-- It never drops or rewrites existing data. Existing tasks start as "not_submitted"
-- with zero review / revision counts. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Configurable Performance Settings (single row)
-- ---------------------------------------------------------------------------
create table if not exists public.performance_settings (
  id text primary key default 'default' check (id = 'default'),
  -- Points awarded once per task when it is approved on its first submission
  first_submission_bonus numeric(10, 2) not null default 10
    check (first_submission_bonus >= 0),
  -- Points deducted per "Revision Required" decision
  revision_deduction numeric(10, 2) not null default 2
    check (revision_deduction >= 0),
  -- 'flat'       = every chargeable revision deducts revision_deduction
  -- 'escalating' = the Nth chargeable revision deducts revision_deduction * N
  deduction_mode text not null default 'flat'
    check (deduction_mode in ('flat', 'escalating')),
  -- Number of revisions per task that are free before deductions start
  free_revisions integer not null default 0
    check (free_revisions >= 0),
  -- Optional cap on total revision deductions per task (null = no cap)
  max_deduction_per_task numeric(10, 2)
    check (max_deduction_per_task is null or max_deduction_per_task >= 0),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists performance_settings_set_updated_at on public.performance_settings;
create trigger performance_settings_set_updated_at
  before update on public.performance_settings
  for each row execute function private.set_updated_at();

insert into public.performance_settings (id)
values ('default')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Review summary columns on tasks (kept separate from is_completed)
-- ---------------------------------------------------------------------------
alter table public.tasks
  add column if not exists review_status text not null default 'not_submitted',
  add column if not exists submission_count integer not null default 0,
  add column if not exists review_count integer not null default 0,
  add column if not exists revision_count integer not null default 0,
  add column if not exists reopen_count integer not null default 0,
  add column if not exists first_submission_approved boolean,
  add column if not exists first_submission_bonus_awarded boolean not null default false,
  add column if not exists bonus_points numeric(10, 2) not null default 0,
  add column if not exists deduction_points numeric(10, 2) not null default 0,
  add column if not exists last_submitted_at timestamptz,
  add column if not exists last_reviewed_at timestamptz,
  add column if not exists approved_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_review_status_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_review_status_check
      check (review_status in ('not_submitted', 'submitted', 'revision_required', 'approved', 'reopened'));
  end if;
end $$;

create index if not exists tasks_review_status_idx on public.tasks (review_status);

-- Review columns may only be changed by the review workflow functions below.
create or replace function private.guard_task_review_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.review_write', true), '') = 'on' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.review_status <> 'not_submitted'
      or new.submission_count <> 0
      or new.review_count <> 0
      or new.revision_count <> 0
      or new.reopen_count <> 0
      or new.first_submission_approved is not null
      or new.first_submission_bonus_awarded
      or new.bonus_points <> 0
      or new.deduction_points <> 0
      or new.last_submitted_at is not null
      or new.last_reviewed_at is not null
      or new.approved_at is not null then
      raise exception 'Review fields can only be set through the review workflow.';
    end if;
    return new;
  end if;

  if (new.review_status, new.submission_count, new.review_count, new.revision_count,
      new.reopen_count, new.first_submission_approved, new.first_submission_bonus_awarded,
      new.bonus_points, new.deduction_points, new.last_submitted_at,
      new.last_reviewed_at, new.approved_at)
     is distinct from
     (old.review_status, old.submission_count, old.review_count, old.revision_count,
      old.reopen_count, old.first_submission_approved, old.first_submission_bonus_awarded,
      old.bonus_points, old.deduction_points, old.last_submitted_at,
      old.last_reviewed_at, old.approved_at) then
    raise exception 'Review fields can only be changed through the review workflow.';
  end if;

  return new;
end;
$$;

drop trigger if exists tasks_guard_review_columns on public.tasks;
create trigger tasks_guard_review_columns
  before insert or update on public.tasks
  for each row execute function private.guard_task_review_columns();

-- ---------------------------------------------------------------------------
-- 3. Permanent, append-only review history
-- ---------------------------------------------------------------------------
-- One row per event: a submission, a review decision, or a reopen.
-- Rows keep snapshots of the task and designer so the monthly report stays
-- accurate even if the task is later edited, reassigned or deleted.
create table if not exists public.task_review_events (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks(id) on delete set null,
  designer_id uuid references public.designers(id) on delete set null,
  designer_name text not null default '',
  task_description text not null default '',
  task_priority public.task_priority not null,
  event_type text not null
    check (event_type in ('submission', 'approved', 'revision_required', 'reopened')),
  round_number integer not null check (round_number >= 0),
  review_number integer check (review_number is null or review_number >= 1),
  revision_number integer check (revision_number is null or revision_number >= 1),
  is_first_submission boolean not null default false,
  feedback text,
  submitted_at timestamptz,
  occurred_at timestamptz not null default now(),
  bonus_points numeric(10, 2) not null default 0 check (bonus_points >= 0),
  deduction_points numeric(10, 2) not null default 0 check (deduction_points >= 0),
  settings_snapshot jsonb,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name text,
  created_at timestamptz not null default now()
);

create index if not exists task_review_events_task_idx
  on public.task_review_events (task_id, occurred_at, created_at);
create index if not exists task_review_events_designer_idx
  on public.task_review_events (designer_id, occurred_at);
create index if not exists task_review_events_occurred_idx
  on public.task_review_events (occurred_at desc);

-- Database-level duplicate protection
create unique index if not exists task_review_events_one_submission_per_round_idx
  on public.task_review_events (task_id, round_number)
  where event_type = 'submission';
create unique index if not exists task_review_events_unique_review_number_idx
  on public.task_review_events (task_id, review_number)
  where review_number is not null;
create unique index if not exists task_review_events_unique_revision_number_idx
  on public.task_review_events (task_id, revision_number)
  where event_type = 'revision_required';
create unique index if not exists task_review_events_one_bonus_per_task_idx
  on public.task_review_events (task_id)
  where event_type = 'approved' and bonus_points > 0;

-- History rows can never be edited or deleted. The only permitted update is
-- the automatic ON DELETE SET NULL when a task or designer is removed.
create or replace function private.protect_review_events()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Review history records are permanent and cannot be deleted.';
  end if;

  if (to_jsonb(new) - 'task_id' - 'designer_id') = (to_jsonb(old) - 'task_id' - 'designer_id')
     and (new.task_id is null or new.task_id = old.task_id)
     and (new.designer_id is null or new.designer_id = old.designer_id) then
    return new;
  end if;

  raise exception 'Review history records are permanent and cannot be modified.';
end;
$$;

drop trigger if exists task_review_events_protect on public.task_review_events;
create trigger task_review_events_protect
  before update or delete on public.task_review_events
  for each row execute function private.protect_review_events();

-- ---------------------------------------------------------------------------
-- 4. Workflow functions (atomic; row-locked; called via supabase.rpc)
-- ---------------------------------------------------------------------------
create or replace function private.current_actor_name()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(trim(m.full_name), ''), m.email, 'Manager')
  from public.managers m
  where m.user_id = (select auth.uid());
$$;

revoke execute on function private.current_actor_name() from PUBLIC, anon;
grant execute on function private.current_actor_name() to authenticated;

-- Record a designer submission (a new round).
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

  select * into v_task from public.tasks where id = p_task_id for update;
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

-- Record a manager review decision for the pending submission.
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

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  if v_task.review_status = 'approved' then
    raise exception 'This task is already approved. Reopen it before recording another review.';
  end if;
  if v_task.review_status <> 'submitted' then
    raise exception 'There is no pending submission to review. Record the designer''s submission first.';
  end if;

  select * into v_settings from public.performance_settings where id = 'default';
  if not found then
    insert into public.performance_settings (id) values ('default')
    on conflict (id) do nothing;
    select * into v_settings from public.performance_settings where id = 'default';
  end if;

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

-- Explicitly reopen an approved task so it can be submitted and reviewed again.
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

  select * into v_task from public.tasks where id = p_task_id for update;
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

revoke execute on function public.submit_task_work(uuid, text, timestamptz) from PUBLIC, anon;
revoke execute on function public.review_task(uuid, text, text) from PUBLIC, anon;
revoke execute on function public.reopen_task_review(uuid, text) from PUBLIC, anon;
grant execute on function public.submit_task_work(uuid, text, timestamptz) to authenticated;
grant execute on function public.review_task(uuid, text, text) to authenticated;
grant execute on function public.reopen_task_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Grants & Row Level Security
-- ---------------------------------------------------------------------------
revoke all on public.performance_settings from anon, authenticated;
revoke all on public.task_review_events from anon, authenticated;

grant select, insert, update on public.performance_settings to authenticated;
-- History is read-only for clients (no insert/update/delete/truncate);
-- rows are written only by the workflow functions above.
grant select on public.task_review_events to authenticated;

alter table public.performance_settings enable row level security;
alter table public.task_review_events enable row level security;

drop policy if exists "Active managers can view performance settings" on public.performance_settings;
create policy "Active managers can view performance settings"
  on public.performance_settings for select
  to authenticated
  using ((select private.is_active_manager()));

drop policy if exists "Active managers can insert performance settings" on public.performance_settings;
create policy "Active managers can insert performance settings"
  on public.performance_settings for insert
  to authenticated
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can update performance settings" on public.performance_settings;
create policy "Active managers can update performance settings"
  on public.performance_settings for update
  to authenticated
  using ((select private.is_active_manager()))
  with check ((select private.is_active_manager()));

drop policy if exists "Active managers can view review history" on public.task_review_events;
create policy "Active managers can view review history"
  on public.task_review_events for select
  to authenticated
  using ((select private.is_active_manager()));

-- Make the new tables and functions visible to the API immediately
notify pgrst, 'reload schema';
