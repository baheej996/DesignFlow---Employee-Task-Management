-- DesignFlow - Designers' own ERP results and team leads' own daily task
-- Run AFTER 0018_delete_empty_team.sql in the Supabase SQL Editor.
-- Safe to re-run.
--
-- Rebuilt on 2026-12-28 from the live database, where these changes had been made
-- without a migration. The live database already has all of it.

begin;

-- ---------------------------------------------------------------------------
-- 1. Let signed-in users look up names in the private schema. The trigger in
--    section 3 runs as the signed-in user and calls private.is_active_manager();
--    without this, every task update fails with "permission denied for schema
--    private". Tables and functions in the schema keep their own permissions,
--    and the schema is still not exposed through the API.
-- ---------------------------------------------------------------------------
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The team a designer leads, if any, and the title of their daily task.
--    The title must match the one built in src/lib/types.ts.
-- ---------------------------------------------------------------------------
alter table public.designers
  add column if not exists lead_team text;

alter table public.designers drop constraint if exists designers_lead_team_length;
alter table public.designers
  add constraint designers_lead_team_length
  check (lead_team is null or char_length(lead_team) between 1 and 60);

create or replace function private.current_designer_lead_title()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select 'LEADING '
    || upper(regexp_replace(trim(d.lead_team), '\s+team$', '', 'i'))
    || ' TEAM'
  from public.designers d
  where d.id = (select private.current_designer_id())
    and d.lead_team is not null
    and trim(d.lead_team) <> '';
$$;

revoke execute on function private.current_designer_lead_title() from PUBLIC, anon;
grant execute on function private.current_designer_lead_title() to authenticated;

drop policy if exists "Leads can add own lead task" on public.tasks;
create policy "Leads can add own lead task"
  on public.tasks for insert to authenticated
  with check (
    designer_id = (select private.current_designer_id())
    and title = (select private.current_designer_lead_title())
    and is_completed = false
    and created_by = (select auth.uid())
    -- A day either side allows for the time difference from the database's UTC.
    and assigned_date >= current_date - 1
    and assigned_date <= current_date + 1
  );

-- ---------------------------------------------------------------------------
-- 3. Designers can save the ERP result on their own tasks, and nothing else.
--    The trigger is created before the policy that allows the updates.
-- ---------------------------------------------------------------------------
create or replace function private.guard_designer_task_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  erp_columns text[] := array[
    'external_sync_status', 'external_sync_error', 'external_synced_at',
    'external_task_id', 'updated_at'
  ];
begin
  -- Not security definer: current_user must be the role making the update.
  if current_user = 'authenticated' and not (select private.is_active_manager()) then
    if (to_jsonb(new) - erp_columns) is distinct from (to_jsonb(old) - erp_columns) then
      raise exception 'Designers can only view their tasks.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_guard_designer_update on public.tasks;
create trigger tasks_guard_designer_update
  before update on public.tasks
  for each row execute function private.guard_designer_task_update();

drop policy if exists "Designers can record ERP result on own tasks" on public.tasks;
create policy "Designers can record ERP result on own tasks"
  on public.tasks for update to authenticated
  using (designer_id = (select private.current_designer_id()))
  with check (designer_id = (select private.current_designer_id()));

drop policy if exists "Designers can log ERP result for own tasks" on public.integration_logs;
create policy "Designers can log ERP result for own tasks"
  on public.integration_logs for insert to authenticated
  with check (exists (
    select 1 from public.tasks t
    where t.id = task_id and t.designer_id = (select private.current_designer_id())
  ));

commit;
