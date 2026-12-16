-- DesignFlow - Approve ERP task requests
-- Additive migration: run AFTER 0012_optional_description.sql in the Supabase SQL Editor.
-- Links a task to the ERP task request it was approved from. The unique index
-- guarantees one request can never become two tasks. Safe to re-run.

alter table public.tasks
  add column if not exists erp_request_id text;

create unique index if not exists tasks_erp_request_id_key
  on public.tasks (erp_request_id)
  where erp_request_id is not null;

-- Make the new column visible to the API straight away.
notify pgrst, 'reload schema';
