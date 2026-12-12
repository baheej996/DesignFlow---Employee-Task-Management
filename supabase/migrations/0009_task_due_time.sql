-- DesignFlow - Task due times
-- Additive migration: run AFTER 0008_task_due_date.sql in the Supabase SQL Editor.
-- Adds an optional time of day to a task's due date. A task with a due date
-- but no due time is due at the end of that day. Safe to re-run.

alter table public.tasks
  add column if not exists due_time time;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_due_time_check'
  ) then
    alter table public.tasks
      add constraint tasks_due_time_check
      check (due_time is null or due_date is not null);
  end if;
end $$;
