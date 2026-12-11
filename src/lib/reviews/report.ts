import { toNumber } from "@/lib/reviews/scoring";
import type { ColorToken, Designer, ReviewEvent, TaskItem } from "@/lib/types";

export interface DesignerMonthRow {
  key: string;
  designerId: string | null;
  name: string;
  color: ColorToken;
  isActive: boolean;
  tasksAssigned: number;
  tasksCompleted: number;
  submissions: number;
  reviews: number;
  approvals: number;
  revisions: number;
  reopens: number;
  firstReviews: number;
  firstSubmissionApprovals: number;
  /** null when no first reviews happened in the month */
  firstPassRate: number | null;
  bonus: number;
  deduction: number;
  net: number;
  events: ReviewEvent[];
}

export interface MonthlyReport {
  month: string;
  rows: DesignerMonthRow[];
  totals: Omit<
    DesignerMonthRow,
    "key" | "designerId" | "name" | "color" | "isActive" | "events"
  >;
}

/** "YYYY-MM" for a timestamp, in the viewer's local time zone. */
export function localMonthKey(value: string | Date): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function emptyRow(
  key: string,
  designerId: string | null,
  name: string,
  color: ColorToken,
  isActive: boolean
): DesignerMonthRow {
  return {
    key,
    designerId,
    name,
    color,
    isActive,
    tasksAssigned: 0,
    tasksCompleted: 0,
    submissions: 0,
    reviews: 0,
    approvals: 0,
    revisions: 0,
    reopens: 0,
    firstReviews: 0,
    firstSubmissionApprovals: 0,
    firstPassRate: null,
    bonus: 0,
    deduction: 0,
    net: 0,
    events: [],
  };
}

/**
 * Builds the Monthly Designer Performance Report.
 * - Task counts use the task's assignment month.
 * - Review metrics and points use the month each review record happened,
 *   attributed to the designer recorded on that review (so later reassignment
 *   or deletion of a task never rewrites past months).
 */
export function buildMonthlyReport(
  month: string,
  designers: Designer[],
  tasks: TaskItem[],
  events: ReviewEvent[]
): MonthlyReport {
  const rows = new Map<string, DesignerMonthRow>();

  for (const d of designers) {
    if (d.is_active) {
      rows.set(d.id, emptyRow(d.id, d.id, d.name, d.color_token, true));
    }
  }

  const designerById = new Map(designers.map((d) => [d.id, d]));

  function rowFor(designerId: string | null, fallbackName: string) {
    const key = designerId ?? `name:${fallbackName || "Unknown"}`;
    let row = rows.get(key);
    if (!row) {
      const d = designerId ? designerById.get(designerId) : undefined;
      row = emptyRow(
        key,
        designerId,
        d?.name ?? (fallbackName || "Unknown Designer"),
        d?.color_token ?? "indigo",
        d?.is_active ?? false
      );
      rows.set(key, row);
    }
    return row;
  }

  for (const task of tasks) {
    if (!task.assigned_date.startsWith(month)) continue;
    if (!task.designer_id) continue; // unassigned tasks count for no designer
    const row = rowFor(task.designer_id, task.designer?.name ?? "");
    row.tasksAssigned += 1;
    if (task.is_completed) row.tasksCompleted += 1;
  }

  const monthEvents = events
    .filter((e) => localMonthKey(e.occurred_at) === month)
    .sort(
      (a, b) =>
        new Date(a.occurred_at).getTime() - new Date(b.occurred_at).getTime() ||
        a.created_at.localeCompare(b.created_at)
    );

  for (const event of monthEvents) {
    const row = rowFor(event.designer_id, event.designer_name);
    row.events.push(event);
    const bonus = toNumber(event.bonus_points);
    const deduction = toNumber(event.deduction_points);
    row.bonus += bonus;
    row.deduction += deduction;

    switch (event.event_type) {
      case "submission":
        row.submissions += 1;
        break;
      case "approved":
        row.reviews += 1;
        row.approvals += 1;
        if (event.review_number === 1) row.firstReviews += 1;
        if (event.is_first_submission) row.firstSubmissionApprovals += 1;
        break;
      case "revision_required":
        row.reviews += 1;
        row.revisions += 1;
        if (event.review_number === 1) row.firstReviews += 1;
        break;
      case "reopened":
        row.reopens += 1;
        break;
    }
  }

  const list = Array.from(rows.values());
  const totals = {
    tasksAssigned: 0,
    tasksCompleted: 0,
    submissions: 0,
    reviews: 0,
    approvals: 0,
    revisions: 0,
    reopens: 0,
    firstReviews: 0,
    firstSubmissionApprovals: 0,
    firstPassRate: null as number | null,
    bonus: 0,
    deduction: 0,
    net: 0,
  };

  for (const row of list) {
    row.net = row.bonus - row.deduction;
    row.firstPassRate =
      row.firstReviews > 0 ? row.firstSubmissionApprovals / row.firstReviews : null;

    totals.tasksAssigned += row.tasksAssigned;
    totals.tasksCompleted += row.tasksCompleted;
    totals.submissions += row.submissions;
    totals.reviews += row.reviews;
    totals.approvals += row.approvals;
    totals.revisions += row.revisions;
    totals.reopens += row.reopens;
    totals.firstReviews += row.firstReviews;
    totals.firstSubmissionApprovals += row.firstSubmissionApprovals;
    totals.bonus += row.bonus;
    totals.deduction += row.deduction;
  }
  totals.net = totals.bonus - totals.deduction;
  totals.firstPassRate =
    totals.firstReviews > 0
      ? totals.firstSubmissionApprovals / totals.firstReviews
      : null;

  // Hide archived designers with no activity in the month
  const visible = list.filter(
    (r) => r.isActive || r.tasksAssigned > 0 || r.events.length > 0
  );
  visible.sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));

  return { month, rows: visible, totals };
}
