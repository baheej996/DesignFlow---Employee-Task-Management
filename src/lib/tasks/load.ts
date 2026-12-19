import type { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { normalizeTask } from "@/lib/reviews/server";
import { TASK_SELECT } from "@/lib/tasks/select";
import type { TaskItem } from "@/lib/types";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

/** How many days of history the task dashboard loads up front. */
export const DASHBOARD_HISTORY_DAYS = 90;

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isDateString(value: unknown): value is string {
  return typeof value === "string" && DATE_REGEX.test(value);
}

/** YYYY-MM-DD for `days` days before today (server local time). */
export function daysAgoDateString(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** The day before a YYYY-MM-DD date. */
export function previousDateString(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

/** A valid date-time string, such as an ISO timestamp from the browser. */
export function isTimestampString(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value));
}

/**
 * A completion time sent by the browser, as an ISO timestamp. Null when it is
 * missing, unreadable or in the future (a few minutes of clock difference allowed).
 */
export function parseCompletedAt(value: string): string | null {
  if (!value || !isTimestampString(value)) return null;
  const time = Date.parse(value);
  if (time > Date.now() + 5 * 60_000 || time < Date.UTC(2000, 0, 1)) return null;
  return new Date(time).toISOString();
}

/**
 * Loads tasks newest first, paging past Supabase's 1,000-row limit.
 * `from` / `to` are inclusive YYYY-MM-DD bounds on assigned_date.
 */
export async function loadTasks(
  supabase: ServerSupabase,
  filters: {
    from?: string | null;
    to?: string | null;
    designerId?: string | null;
    /** Only tasks with no designer. */
    unassigned?: boolean;
    /** Only tasks that are not completed. */
    pending?: boolean;
    /** Only tasks completed at or after this time (ISO timestamp). */
    completedFrom?: string | null;
    /** Only tasks completed before this time (ISO timestamp). */
    completedTo?: string | null;
  } = {}
): Promise<{ tasks: TaskItem[]; error: string | null }> {
  const { data, error } = await fetchAllRows<Record<string, unknown>>(() => {
    let query = supabase.from("tasks").select(TASK_SELECT);
    if (filters.from) query = query.gte("assigned_date", filters.from);
    if (filters.to) query = query.lte("assigned_date", filters.to);
    if (filters.designerId) query = query.eq("designer_id", filters.designerId);
    if (filters.unassigned) query = query.is("designer_id", null);
    if (filters.pending) query = query.eq("is_completed", false);
    if (filters.completedFrom) query = query.gte("completed_at", filters.completedFrom);
    if (filters.completedTo) query = query.lt("completed_at", filters.completedTo);
    return query
      .order("assigned_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
  });

  return {
    tasks: data.map((row) => normalizeTask(row)),
    error: error?.message ?? null,
  };
}
