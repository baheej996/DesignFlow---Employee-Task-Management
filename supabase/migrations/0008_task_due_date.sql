-- DesignFlow - Task due dates
-- Additive migration: run AFTER 0007_unassigned_tasks.sql in the Supabase SQL Editor.
-- Adds an optional due date to each task. Existing tasks keep no due date.
-- Safe to re-run.

alter table public.tasks
  add column if not exists due_date date;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_due_date_check'
  ) then
    alter table public.tasks
      add constraint tasks_due_date_check
      check (due_date is null or due_date >= assigned_date);
  end if;
end $$;

create index if not exists tasks_open_due_date_idx
  on public.tasks (due_date)
  where due_date is not null and is_completed = false;
