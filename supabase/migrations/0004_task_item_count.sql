-- DesignFlow - Task item count
-- Additive migration: run AFTER 0003_review_crud_undo.sql in the Supabase SQL Editor.
-- Adds an item count to each task (e.g. how many posters were delivered under one
-- "Poster design" task). Existing tasks default to 1. Safe to re-run.

alter table public.tasks
  add column if not exists item_count integer not null default 1;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_item_count_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_item_count_check
      check (item_count between 1 and 10000);
  end if;
end $$;
