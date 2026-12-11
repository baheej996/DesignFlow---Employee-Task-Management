-- DesignFlow - Task work source (in-house vs outsourced)
-- Additive migration: run AFTER 0005_designer_self_view.sql in the Supabase SQL Editor.
-- Records whether a task was done in-house or outsourced. Existing tasks default to
-- 'inhouse'. Safe to re-run.

alter table public.tasks
  add column if not exists work_source text not null default 'inhouse';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'tasks_work_source_check'
      and conrelid = 'public.tasks'::regclass
  ) then
    alter table public.tasks
      add constraint tasks_work_source_check
      check (work_source in ('inhouse', 'outsource'));
  end if;
end $$;
