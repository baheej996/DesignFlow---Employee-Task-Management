-- DesignFlow - Delete empty teams
-- Run AFTER 0017_task_activity.sql in the Supabase SQL Editor, and BEFORE deploying the
-- app version that uses it. Additive: the previous app version keeps working.
-- Safe to re-run.
--
-- The owner can delete a team only when nothing of value is in it: no lead with access,
-- no pending lead invitation, no team members (archived ones included), no tasks and no
-- reviews. The owner can't see inside other teams, so this check runs here, and only
-- says why a team can't be deleted, never what is in it.

begin;

create or replace function public.delete_empty_team(p_team_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'Only the owner can delete teams.' using errcode = '42501';
  end if;

  -- Locks the team, so nobody is added to it while it is being checked.
  perform 1 from public.teams where id = p_team_id for update;
  if not found then
    return 'not_found';
  end if;

  if exists (select 1 from public.managers where team_id = p_team_id and is_active) then
    return 'has_lead';
  end if;
  if exists (
    select 1 from public.lead_invites where team_id = p_team_id and expires_at > now()
  ) then
    return 'has_invite';
  end if;
  if exists (select 1 from public.designers where team_id = p_team_id)
     or exists (select 1 from public.tasks where team_id = p_team_id)
     or exists (select 1 from public.task_review_events where team_id = p_team_id) then
    return 'not_empty';
  end if;

  -- People whose access was removed stay linked to their old team; unlink them.
  update public.managers set team_id = null where team_id = p_team_id and not is_active;
  delete from public.performance_settings where team_id = p_team_id;
  -- Expired invitations, the page code and history entries go with the team.
  delete from public.teams where id = p_team_id;
  return 'deleted';
end;
$$;

revoke execute on function public.delete_empty_team(uuid) from PUBLIC, anon;
grant execute on function public.delete_empty_team(uuid) to authenticated;

commit;
