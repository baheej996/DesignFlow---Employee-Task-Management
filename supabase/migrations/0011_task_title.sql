-- DesignFlow - Work title for tasks
-- Additive migration: run AFTER 0010_erp_sync.sql in the Supabase SQL Editor.
-- A short title next to the work description; it is also the task's title on
-- the company ERP. Older tasks keep no title (null). Safe to re-run.

alter table public.tasks
  add column if not exists title text;
