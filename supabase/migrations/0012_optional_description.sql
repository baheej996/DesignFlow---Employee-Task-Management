-- DesignFlow - Work description becomes optional
-- Additive migration: run AFTER 0011_task_title.sql in the Supabase SQL Editor.
-- A task may now have only a work title; an empty description is stored as ''.
-- Safe to re-run.

alter table public.tasks
  drop constraint if exists tasks_description_check;

alter table public.tasks
  alter column description set default '';
