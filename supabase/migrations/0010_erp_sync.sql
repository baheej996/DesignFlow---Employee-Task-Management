-- DesignFlow - Vandmark ERP task sync
-- Additive migration: run AFTER 0009_task_due_time.sql in the Supabase SQL Editor.
-- Lets a task be sent to the company ERP (erp.vandmark.com) as well, and links
-- each designer to their ERP employee. Safe to re-run.

-- Whether this task should also be created on the ERP.
alter table public.tasks
  add column if not exists sync_to_erp boolean not null default false;

-- 'syncing' marks a task while it is being sent, so two requests can never
-- create it twice on the ERP.
alter table public.tasks
  drop constraint if exists tasks_external_sync_status_check;
alter table public.tasks
  add constraint tasks_external_sync_status_check
  check (external_sync_status in ('pending', 'syncing', 'synced', 'failed', 'not_configured'));

-- The ERP employee each designer is assigned as (ERP "Assign To").
alter table public.designers
  add column if not exists erp_employee_id text,
  add column if not exists erp_employee_name text;
