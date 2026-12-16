-- DesignFlow - Invite and delete team leads
-- Run AFTER 0015_erp_logins.sql in the Supabase SQL Editor, and BEFORE deploying the
-- app version that uses it. Additive: the previous app version keeps working.
-- Safe to re-run.

begin;

-- ---------------------------------------------------------------------------
-- 1. Invitations. The token in the link is what proves the person was invited,
--    so signing up with an invited email address alone gives no access.
-- ---------------------------------------------------------------------------
create table if not exists public.lead_invites (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(extensions.gen_random_bytes(32), 'hex'),
  email text not null,
  full_name text not null,
  team_id uuid not null references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);
create unique index if not exists lead_invites_email_key on public.lead_invites (lower(email));

revoke all on public.lead_invites from anon, authenticated;
grant select, delete on public.lead_invites to authenticated;
alter table public.lead_invites enable row level security;

drop policy if exists "The owner can view invitations" on public.lead_invites;
create policy "The owner can view invitations"
  on public.lead_invites for select to authenticated
  using ((select private.is_owner()));
drop policy if exists "The owner can cancel invitations" on public.lead_invites;
create policy "The owner can cancel invitations"
  on public.lead_invites for delete to authenticated
  using ((select private.is_owner()));

-- Inviting the same email again replaces the earlier link.
create or replace function public.create_lead_invite(
  p_full_name text,
  p_email text,
  p_team_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, ''));
  v_id uuid;
begin
  if not private.is_owner() then
    raise exception 'Only the owner can invite team leads.' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 120 then
    raise exception 'Enter the lead''s name.' using errcode = '22023';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.teams where id = p_team_id) then
    raise exception 'Choose a team.' using errcode = '22023';
  end if;
  if exists (select 1 from public.designers where lower(trim(email)) = v_email) then
    raise exception 'This email belongs to a team member, so it can''t be used for a lead.'
      using errcode = '22023';
  end if;
  if exists (select 1 from public.managers where lower(trim(email)) = v_email) then
    raise exception 'This person already has an account. Find them in the list below.'
      using errcode = '22023';
  end if;

  delete from public.lead_invites where lower(email) = v_email;
  insert into public.lead_invites (email, full_name, team_id)
  values (v_email, v_name, p_team_id)
  returning id into v_id;
  return v_id;
end;
$$;

-- What the invitation page shows. Needs the token, so it reveals nothing to others.
create or replace function public.get_lead_invite(p_token text)
returns table (email text, full_name text, team_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.email, i.full_name, t.name
  from public.lead_invites i
  join public.teams t on t.id = i.team_id
  where i.token = p_token and i.expires_at > now();
$$;

-- ---------------------------------------------------------------------------
-- 2. New accounts: a valid invitation puts the lead straight into their team
-- ---------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  has_active_manager boolean;
  is_member_email boolean;
  v_team uuid;
  v_invite public.lead_invites%rowtype;
begin
  -- Serialize bootstrap check to prevent race conditions on concurrent signups
  perform pg_advisory_xact_lock(hashtext('public.managers_bootstrap_lock'));

  select exists(
    select 1 from public.managers where is_active = true
  ) into has_active_manager;

  -- The link works once, and only for the email address it was made for.
  if has_active_manager then
    delete from public.lead_invites
     where token = new.raw_user_meta_data ->> 'invite_token'
       and lower(email) = lower(coalesce(new.email, ''))
       and expires_at > now()
    returning * into v_invite;
    if v_invite.id is not null then
      insert into public.managers (user_id, email, full_name, is_active, is_owner, team_id)
      values (new.id, new.email, v_invite.full_name, true, false, v_invite.team_id)
      on conflict (user_id) do nothing;
      return new;
    end if;
  end if;

  select exists(
    select 1 from public.designers
    where email is not null
      and trim(email) <> ''
      and lower(trim(email)) = lower(coalesce(new.email, ''))
  ) into is_member_email;

  -- Accounts whose email belongs to a team member get the read-only view only.
  if has_active_manager and is_member_email then
    return new;
  end if;

  if not has_active_manager then
    select id into v_team from public.teams order by created_at, id limit 1;
    if v_team is null then
      insert into public.teams (name) values ('Design Team') returning id into v_team;
    end if;
  end if;

  insert into public.managers (user_id, email, full_name, is_active, is_owner, team_id)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    not has_active_manager,
    not has_active_manager and not exists (select 1 from public.managers where is_owner),
    v_team
  )
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Renaming and deleting leads
-- ---------------------------------------------------------------------------
-- The existing rule limits this to the owner, and to other people's accounts.
grant update (full_name) on public.managers to authenticated;

-- Deletes the lead's account, including their sign-in and saved ERP login. The
-- team keeps its members, tasks and review history.
create or replace function public.delete_lead(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_owner() then
    raise exception 'Only the owner can delete team leads.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.managers where user_id = p_user_id and not is_owner
  ) then
    raise exception 'This team lead was not found.' using errcode = 'P0002';
  end if;

  -- Lets the review history drop its link to the account; the name stays.
  perform set_config('app.review_write', 'on', true);
  delete from auth.users where id = p_user_id;
  perform set_config('app.review_write', '', true);
end;
$$;

-- Accounts waiting for approval that really belong to someone's team member. They
-- need no approval, so the owner's list leaves them out.
create or replace function public.member_account_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id
  from public.managers m
  where private.is_owner()
    and not m.is_active
    and exists (
      select 1 from public.designers d where lower(trim(d.email)) = lower(trim(m.email))
    );
$$;

revoke execute on function public.create_lead_invite(text, text, uuid) from PUBLIC, anon;
revoke execute on function public.delete_lead(uuid) from PUBLIC, anon;
revoke execute on function public.member_account_ids() from PUBLIC, anon;
revoke execute on function public.get_lead_invite(text) from PUBLIC;
grant execute on function public.create_lead_invite(text, text, uuid) to authenticated;
grant execute on function public.delete_lead(uuid) to authenticated;
grant execute on function public.member_account_ids() to authenticated;
grant execute on function public.get_lead_invite(text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
