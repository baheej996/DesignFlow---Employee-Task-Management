-- DesignFlow - Today's and yesterday's history
-- Run AFTER 0016_lead_invites.sql in the Supabase SQL Editor, and BEFORE deploying the
-- app version that uses it. Additive: the previous app version keeps working.
-- Safe to re-run.
--
-- Every change to a task (added, deleted, completed, reopened, assigned, unassigned,
-- description added, edited) is written here by the database itself, so nothing is
-- missed whichever page or ERP approval made the change. Entries older than two days
-- are removed automatically; the History page shows today and yesterday.

begin;

-- ---------------------------------------------------------------------------
-- 1. The log. It keeps its own copy of the task's name and the team member's
--    name, so an entry still reads well after the task is deleted.
-- ---------------------------------------------------------------------------
create table if not exists public.task_activity (
  id bigint generated always as identity primary key,
  team_id uuid not null references public.teams(id) on delete cascade,
  task_id uuid not null,
  action text not null check (action in (
    'created', 'deleted', 'completed', 'reopened',
    'assigned', 'unassigned', 'reassigned', 'description_added', 'edited'
  )),
  task_label text not null,
  designer_name text,
  previous_designer_name text,
  -- For 'edited': [{ "field": "priority", "from": "Standard", "to": "Major" }, ...]
  changes jsonb,
  occurred_at timestamptz not null default now()
);

create index if not exists task_activity_team_idx
  on public.task_activity (team_id, occurred_at desc);
create index if not exists task_activity_occurred_idx
  on public.task_activity (occurred_at);

-- Leads read their own team's history. Only the trigger below writes to it.
revoke all on public.task_activity from anon, authenticated;
grant select on public.task_activity to authenticated;
alter table public.task_activity enable row level security;

drop policy if exists "Team leads can view their team's history" on public.task_activity;
create policy "Team leads can view their team's history"
  on public.task_activity for select to authenticated
  using (team_id = (select private.current_team_id()));

-- ---------------------------------------------------------------------------
-- 2. Writing the log
-- ---------------------------------------------------------------------------
create or replace function private.log_task_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.tasks;
  v_label text;
  v_new_designer text;
  v_old_designer text;
  v_changes jsonb := '[]'::jsonb;
begin
  if tg_op = 'DELETE' then
    v_row := old;
  else
    v_row := new;
  end if;
  v_label := left(coalesce(nullif(trim(v_row.title), ''), trim(v_row.description), ''), 200);

  if tg_op <> 'DELETE' then
    if new.designer_id is not null then
      select name into v_new_designer from public.designers where id = new.designer_id;
    end if;
  end if;
  if tg_op <> 'INSERT' then
    if old.designer_id is not null then
      select name into v_old_designer from public.designers where id = old.designer_id;
    end if;
  end if;

  if tg_op = 'INSERT' then
    insert into public.task_activity (team_id, task_id, action, task_label, designer_name)
    values (new.team_id, new.id, 'created', v_label, v_new_designer);
    if new.is_completed then
      insert into public.task_activity (team_id, task_id, action, task_label, designer_name)
      values (new.team_id, new.id, 'completed', v_label, v_new_designer);
    end if;

  elsif tg_op = 'DELETE' then
    insert into public.task_activity (team_id, task_id, action, task_label, designer_name)
    values (old.team_id, old.id, 'deleted', v_label, v_old_designer);

  else
    if new.is_completed is distinct from old.is_completed then
      insert into public.task_activity (team_id, task_id, action, task_label, designer_name)
      values (new.team_id, new.id,
              case when new.is_completed then 'completed' else 'reopened' end,
              v_label, v_new_designer);
    end if;

    if new.designer_id is distinct from old.designer_id then
      insert into public.task_activity
        (team_id, task_id, action, task_label, designer_name, previous_designer_name)
      values (new.team_id, new.id,
              case
                when old.designer_id is null then 'assigned'
                when new.designer_id is null then 'unassigned'
                else 'reassigned'
              end,
              v_label, v_new_designer, v_old_designer);
    end if;

    if trim(coalesce(new.description, '')) is distinct from trim(coalesce(old.description, '')) then
      if trim(coalesce(old.description, '')) = '' then
        insert into public.task_activity (team_id, task_id, action, task_label, designer_name)
        values (new.team_id, new.id, 'description_added', v_label, v_new_designer);
      else
        v_changes := v_changes || jsonb_build_object('field', 'description');
      end if;
    end if;

    if new.title is distinct from old.title then
      v_changes := v_changes || jsonb_build_object('field', 'title', 'from', old.title, 'to', new.title);
    end if;
    if new.priority is distinct from old.priority then
      v_changes := v_changes || jsonb_build_object('field', 'priority', 'from', old.priority, 'to', new.priority);
    end if;
    if new.item_count is distinct from old.item_count then
      v_changes := v_changes || jsonb_build_object('field', 'item_count', 'from', old.item_count, 'to', new.item_count);
    end if;
    if new.work_source is distinct from old.work_source then
      v_changes := v_changes || jsonb_build_object('field', 'work_source', 'from', old.work_source, 'to', new.work_source);
    end if;
    if new.assigned_date is distinct from old.assigned_date then
      v_changes := v_changes || jsonb_build_object('field', 'assigned_date', 'from', old.assigned_date, 'to', new.assigned_date);
    end if;
    if new.due_date is distinct from old.due_date then
      v_changes := v_changes || jsonb_build_object('field', 'due_date', 'from', old.due_date, 'to', new.due_date);
    end if;
    if new.due_time is distinct from old.due_time then
      v_changes := v_changes || jsonb_build_object('field', 'due_time', 'from', old.due_time, 'to', new.due_time);
    end if;

    if jsonb_array_length(v_changes) > 0 then
      insert into public.task_activity (team_id, task_id, action, task_label, designer_name, changes)
      values (new.team_id, new.id, 'edited', v_label, v_new_designer, v_changes);
    end if;
  end if;

  -- History is only kept for two days.
  delete from public.task_activity where occurred_at < now() - interval '2 days';

  return null;
end;
$$;

revoke execute on function private.log_task_activity() from PUBLIC, anon, authenticated;

drop trigger if exists tasks_log_activity on public.tasks;
create trigger tasks_log_activity
  after insert or update or delete on public.tasks
  for each row execute function private.log_task_activity();

commit;
