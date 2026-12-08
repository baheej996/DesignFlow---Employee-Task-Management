-- DesignFlow - Review Management CRUD & Undo Support
-- Additive migration: run AFTER 0002_review_management.sql in the Supabase SQL Editor.
-- Adds atomic RPC functions to edit, undo, and delete review history records while
-- keeping task review counters, statuses, and points strictly consistent. Safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Allow trusted review workflow RPCs (app.review_write = 'on') to modify
--    or delete task_review_events while keeping direct table writes blocked.
-- ---------------------------------------------------------------------------
create or replace function private.protect_review_events()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('app.review_write', true), '') = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Review history records can only be deleted through the review workflow.';
  end if;

  if (to_jsonb(new) - 'task_id' - 'designer_id') = (to_jsonb(old) - 'task_id' - 'designer_id')
     and (new.task_id is null or new.task_id = old.task_id)
     and (new.designer_id is null or new.designer_id = old.designer_id) then
    return new;
  end if;

  raise exception 'Review history records can only be modified through the review workflow.';
end;
$$;

-- Deterministic rank within a task's review timeline
create or replace function private.review_event_rank(
  p_round_number integer,
  p_event_type text
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select p_round_number * 10 + case p_event_type
    when 'submission' then 1
    when 'revision_required' then 2
    when 'approved' then 2
    when 'reopened' then 3
    else 9
  end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Recompute task review summary columns from remaining task_review_events
-- ---------------------------------------------------------------------------
create or replace function private.recompute_task_review_summary(p_task_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_latest public.task_review_events%rowtype;
  v_submissions integer;
  v_reviews integer;
  v_revisions integer;
  v_reopens integer;
  v_first_review_type text;
  v_first_sub_approved boolean;
  v_first_bonus_awarded boolean;
  v_bonus numeric(10, 2);
  v_deduction numeric(10, 2);
  v_last_submitted timestamptz;
  v_last_reviewed timestamptz;
  v_status text;
  v_approved_at timestamptz;
begin
  select *
    into v_latest
    from public.task_review_events
   where task_id = p_task_id
   order by private.review_event_rank(round_number, event_type) desc,
            created_at desc,
            id desc
   limit 1;

  if not found then
    update public.tasks
       set review_status = 'not_submitted',
           submission_count = 0,
           review_count = 0,
           revision_count = 0,
           reopen_count = 0,
           first_submission_approved = null,
           first_submission_bonus_awarded = false,
           bonus_points = 0,
           deduction_points = 0,
           last_submitted_at = null,
           last_reviewed_at = null,
           approved_at = null
     where id = p_task_id;
    return;
  end if;

  select
    count(*) filter (where event_type = 'submission'),
    count(*) filter (where event_type in ('approved', 'revision_required')),
    count(*) filter (where event_type = 'revision_required'),
    count(*) filter (where event_type = 'reopened'),
    coalesce(sum(bonus_points), 0),
    coalesce(sum(deduction_points), 0),
    max(submitted_at) filter (where event_type = 'submission'),
    max(occurred_at) filter (where event_type in ('approved', 'revision_required'))
    into v_submissions, v_reviews, v_revisions, v_reopens,
         v_bonus, v_deduction, v_last_submitted, v_last_reviewed
    from public.task_review_events
   where task_id = p_task_id;

  select event_type
    into v_first_review_type
    from public.task_review_events
   where task_id = p_task_id
     and event_type in ('approved', 'revision_required')
   order by review_number asc nulls last, created_at asc
   limit 1;

  if v_first_review_type is null then
    v_first_sub_approved := null;
  else
    v_first_sub_approved := (v_first_review_type = 'approved');
  end if;

  select exists (
    select 1
      from public.task_review_events
     where task_id = p_task_id
       and event_type = 'approved'
       and is_first_submission = true
  ) into v_first_bonus_awarded;

  v_status := case v_latest.event_type
    when 'submission' then 'submitted'
    when 'approved' then 'approved'
    when 'revision_required' then 'revision_required'
    when 'reopened' then 'reopened'
    else 'not_submitted'
  end;

  v_approved_at := case
    when v_latest.event_type = 'approved' then v_latest.occurred_at
    else null
  end;

  update public.tasks
     set review_status = v_status,
         submission_count = v_submissions,
         review_count = v_reviews,
         revision_count = v_revisions,
         reopen_count = v_reopens,
         first_submission_approved = v_first_sub_approved,
         first_submission_bonus_awarded = v_first_bonus_awarded,
         bonus_points = v_bonus,
         deduction_points = v_deduction,
         last_submitted_at = v_last_submitted,
         last_reviewed_at = v_last_reviewed,
         approved_at = v_approved_at
   where id = p_task_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Update (edit) an existing review history event
-- ---------------------------------------------------------------------------
create or replace function public.update_task_review_event(
  p_task_id uuid,
  p_event_id uuid,
  p_feedback text default null,
  p_submitted_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_event public.task_review_events%rowtype;
  v_feedback text := nullif(trim(coalesce(p_feedback, '')), '');
  v_submitted_at timestamptz;
  v_rank integer;
  v_prev_at timestamptz;
  v_next_at timestamptz;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can edit review records.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_event
    from public.task_review_events
   where id = p_event_id
     and task_id = p_task_id
     for update;

  if not found then
    raise exception 'Review record not found.' using errcode = 'P0002';
  end if;

  if v_event.event_type = 'revision_required' and v_feedback is null then
    raise exception 'Feedback is required when requesting a revision.' using errcode = '22023';
  end if;

  if v_event.event_type = 'reopened' and v_feedback is null then
    raise exception 'Please give a reason for reopening this task.' using errcode = '22023';
  end if;

  perform set_config('app.review_write', 'on', true);

  if v_event.event_type = 'submission' then
    v_submitted_at := coalesce(p_submitted_at, v_event.submitted_at, v_event.occurred_at);

    if p_submitted_at is not null then
      if v_submitted_at > now() + interval '5 minutes' then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be in the future.' using errcode = '22023';
      end if;

      v_rank := private.review_event_rank(v_event.round_number, v_event.event_type);

      select occurred_at
        into v_prev_at
        from public.task_review_events
       where task_id = p_task_id
         and private.review_event_rank(round_number, event_type) < v_rank
       order by private.review_event_rank(round_number, event_type) desc
       limit 1;

      if v_prev_at is not null and v_submitted_at < v_prev_at then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be earlier than the previous event (%).',
          to_char(v_prev_at, 'YYYY-MM-DD HH24:MI') using errcode = '22023';
      end if;

      select occurred_at
        into v_next_at
        from public.task_review_events
       where task_id = p_task_id
         and private.review_event_rank(round_number, event_type) > v_rank
       order by private.review_event_rank(round_number, event_type) asc
       limit 1;

      if v_next_at is not null and v_submitted_at > v_next_at then
        perform set_config('app.review_write', '', true);
        raise exception 'Submission date cannot be later than the next recorded event (%).',
          to_char(v_next_at, 'YYYY-MM-DD HH24:MI') using errcode = '22023';
      end if;
    end if;

    update public.task_review_events
       set feedback = v_feedback,
           submitted_at = v_submitted_at,
           occurred_at = v_submitted_at
     where id = v_event.id;

    -- Keep the matching round review snapshot in sync
    if p_submitted_at is not null then
      update public.task_review_events
         set submitted_at = v_submitted_at
       where task_id = p_task_id
         and round_number = v_event.round_number
         and event_type in ('approved', 'revision_required');
    end if;

    perform private.recompute_task_review_summary(p_task_id);
  else
    update public.task_review_events
       set feedback = v_feedback
     where id = v_event.id;
  end if;

  perform set_config('app.review_write', '', true);
  return v_event.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Undo the most recent review action on a task
-- ---------------------------------------------------------------------------
create or replace function public.undo_last_task_review_event(p_task_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_latest public.task_review_events%rowtype;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can undo review actions.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_latest
    from public.task_review_events
   where task_id = p_task_id
   order by private.review_event_rank(round_number, event_type) desc,
            created_at desc,
            id desc
   limit 1
   for update;

  if not found then
    raise exception 'There are no review actions to undo for this task.' using errcode = 'P0002';
  end if;

  perform set_config('app.review_write', 'on', true);
  delete from public.task_review_events where id = v_latest.id;
  perform private.recompute_task_review_summary(p_task_id);
  perform set_config('app.review_write', '', true);

  return jsonb_build_object(
    'deleted_id', v_latest.id,
    'event_type', v_latest.event_type,
    'round_number', v_latest.round_number
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Delete a specific review record (and any later dependent records)
-- ---------------------------------------------------------------------------
create or replace function public.delete_task_review_event(
  p_task_id uuid,
  p_event_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks%rowtype;
  v_event public.task_review_events%rowtype;
  v_target_rank integer;
  v_deleted_count integer;
begin
  if not private.is_active_manager() then
    raise exception 'Only active managers can delete review records.' using errcode = '42501';
  end if;

  select * into v_task from public.tasks where id = p_task_id for update;
  if not found then
    raise exception 'Task not found.' using errcode = 'P0002';
  end if;

  select *
    into v_event
    from public.task_review_events
   where id = p_event_id
     and task_id = p_task_id
     for update;

  if not found then
    raise exception 'Review record not found.' using errcode = 'P0002';
  end if;

  v_target_rank := private.review_event_rank(v_event.round_number, v_event.event_type);

  perform set_config('app.review_write', 'on', true);
  delete from public.task_review_events
   where task_id = p_task_id
     and (
       private.review_event_rank(round_number, event_type) > v_target_rank
       or id = v_event.id
     );
  get diagnostics v_deleted_count = row_count;

  perform private.recompute_task_review_summary(p_task_id);
  perform set_config('app.review_write', '', true);

  return jsonb_build_object(
    'deleted_count', v_deleted_count,
    'event_type', v_event.event_type,
    'round_number', v_event.round_number
  );
end;
$$;

revoke execute on function public.update_task_review_event(uuid, uuid, text, timestamptz) from PUBLIC, anon;
revoke execute on function public.undo_last_task_review_event(uuid) from PUBLIC, anon;
revoke execute on function public.delete_task_review_event(uuid, uuid) from PUBLIC, anon;

grant execute on function public.update_task_review_event(uuid, uuid, text, timestamptz) to authenticated;
grant execute on function public.undo_last_task_review_event(uuid) to authenticated;
grant execute on function public.delete_task_review_event(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
