-- DesignFlow - Each lead's own ERP login
-- Run AFTER 0014_teams.sql in the Supabase SQL Editor. Safe to re-run.
--
-- The username and password are encrypted by the app before they get here. The key
-- is kept only in the app's settings (VANDMARK_ERP_LOGIN_KEY), so nothing in this
-- table is readable on its own. Each lead can reach only their own row; the owner
-- has no access to other leads' rows.

begin;

create table if not exists public.erp_logins (
  user_id uuid primary key references public.managers(user_id) on delete cascade,
  encrypted_login text not null check (char_length(encrypted_login) between 1 and 4000),
  updated_at timestamptz not null default now()
);

revoke all on public.erp_logins from anon, authenticated;
grant select, insert, update, delete on public.erp_logins to authenticated;
alter table public.erp_logins enable row level security;

drop policy if exists "Approved leads can manage their own ERP login" on public.erp_logins;
create policy "Approved leads can manage their own ERP login"
  on public.erp_logins for all to authenticated
  using (
    user_id = (select auth.uid())
    and (select private.current_team_id()) is not null
  )
  with check (
    user_id = (select auth.uid())
    and (select private.current_team_id()) is not null
  );

commit;

notify pgrst, 'reload schema';
