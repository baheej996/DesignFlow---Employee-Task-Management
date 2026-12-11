-- DesignFlow - Unassigned tasks
-- Additive migration: run AFTER 0006_task_work_source.sql in the Supabase SQL Editor.
-- Lets a task be saved without a designer, so it can be assigned later from the
-- dashboard's Unassigned Tasks panel. Safe to re-run.

alter table public.tasks
  alter column designer_id drop not null;

create index if not exists tasks_unassigned_idx
  on public.tasks (assigned_date desc)
  where designer_id is null;
