import type { createClient } from "@/lib/supabase/server";
import { normalizeSettings } from "@/lib/reviews/scoring";
import { TASK_SELECT } from "@/lib/tasks/select";
import type { PerformanceSettings, ReviewEvent, TaskItem } from "@/lib/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export const REVIEW_EVENT_SELECT = `
  id,
  task_id,
  designer_id,
  designer_name,
  task_description,
  task_priority,
  event_type,
  round_number,
  review_number,
  revision_number,
  is_first_submission,
  feedback,
  submitted_at,
  occurred_at,
  bonus_points,
  deduction_points,
  actor_name,
  created_at
`;

export const MIGRATION_HINT =
  "Review management tables are missing. Run supabase/migrations/0002_review_management.sql in the Supabase SQL Editor.";

export const CRUD_MIGRATION_HINT =
  "Review edit, undo, and delete functions are missing. Run supabase/migrations/0003_review_crud_undo.sql in the Supabase SQL Editor.";

/** True when a PostgREST/Postgres error means the review migration is not applied. */
export function isMissingReviewSchema(
  error: { code?: string; message?: string } | null | undefined
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    error.code === "42883" ||
    /does not exist|could not find the (table|function)/i.test(error.message ?? "")
  );
}

export function normalizeTask(row: Record<string, unknown>): TaskItem {
  const designer = row.designer;
  return {
    ...row,
    designer: Array.isArray(designer) ? designer[0] ?? null : designer ?? null,
  } as TaskItem;
}

export async function loadPerformanceSettings(
  supabase: Supabase
): Promise<{ settings: PerformanceSettings; error: string | null }> {
  const { data, error } = await supabase
    .from("performance_settings")
    .select("*")
    // Row level security returns only the signed-in lead's team.
    .maybeSingle();

  if (error) {
    return {
      settings: normalizeSettings(null),
      error: isMissingReviewSchema(error) ? MIGRATION_HINT : error.message,
    };
  }
  return { settings: normalizeSettings(data), error: null };
}

export async function loadTaskReviewBundle(
  supabase: Supabase,
  taskId: string
): Promise<
  | {
      ok: true;
      task: TaskItem;
      events: ReviewEvent[];
      settings: PerformanceSettings;
    }
  | { ok: false; status: number; error: string }
> {
  const [taskRes, eventsRes, settingsRes] = await Promise.all([
    supabase.from("tasks").select(TASK_SELECT).eq("id", taskId).maybeSingle(),
    supabase
      .from("task_review_events")
      .select(REVIEW_EVENT_SELECT)
      .eq("task_id", taskId)
      .order("occurred_at", { ascending: true })
      .order("created_at", { ascending: true }),
    loadPerformanceSettings(supabase),
  ]);

  if (taskRes.error) {
    return { ok: false, status: 500, error: taskRes.error.message };
  }
  if (!taskRes.data) {
    return { ok: false, status: 404, error: "Task not found." };
  }
  if (eventsRes.error) {
    return {
      ok: false,
      status: isMissingReviewSchema(eventsRes.error) ? 503 : 500,
      error: isMissingReviewSchema(eventsRes.error)
        ? MIGRATION_HINT
        : eventsRes.error.message,
    };
  }

  const EVENT_RANK: Record<ReviewEvent["event_type"], number> = {
    submission: 1,
    revision_required: 2,
    approved: 2,
    reopened: 3,
  };

  const events = ((eventsRes.data ?? []) as ReviewEvent[]).sort(
    (a, b) =>
      a.round_number - b.round_number ||
      EVENT_RANK[a.event_type] - EVENT_RANK[b.event_type] ||
      a.created_at.localeCompare(b.created_at)
  );

  return {
    ok: true,
    task: normalizeTask(taskRes.data as Record<string, unknown>),
    events,
    settings: settingsRes.settings,
  };
}

/** Maps errors raised by the review workflow functions to HTTP statuses. */
export function reviewRpcErrorStatus(error: {
  code?: string;
  message?: string;
}): number {
  if (isMissingReviewSchema(error)) return 503;
  switch (error.code) {
    case "42501":
      return 403;
    case "P0002":
      return 404;
    case "22023":
      return 400;
    case "P0001":
    case "23505":
      return 409;
    default:
      return 500;
  }
}
