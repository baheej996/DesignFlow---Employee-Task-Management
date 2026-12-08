import type {
  PerformanceSettings,
  ReviewStatus,
  TaskItem,
} from "@/lib/types";

export const DEFAULT_PERFORMANCE_SETTINGS: PerformanceSettings = {
  first_submission_bonus: 10,
  revision_deduction: 2,
  deduction_mode: "flat",
  free_revisions: 0,
  max_deduction_per_task: null,
  updated_at: null,
};

export function toNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function formatPoints(value: number, signed = false): string {
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  if (!signed) return text;
  return rounded > 0 ? `+${text}` : text;
}

export function normalizeSettings(
  row: Record<string, unknown> | null | undefined
): PerformanceSettings {
  if (!row) return DEFAULT_PERFORMANCE_SETTINGS;
  return {
    first_submission_bonus: toNumber(row.first_submission_bonus),
    revision_deduction: toNumber(row.revision_deduction),
    deduction_mode: row.deduction_mode === "escalating" ? "escalating" : "flat",
    free_revisions: Math.max(0, Math.trunc(toNumber(row.free_revisions))),
    max_deduction_per_task:
      row.max_deduction_per_task === null ||
      row.max_deduction_per_task === undefined
        ? null
        : toNumber(row.max_deduction_per_task),
    updated_at: (row.updated_at as string | null) ?? null,
  };
}

export interface TaskReviewSummary {
  status: ReviewStatus;
  submissions: number;
  reviews: number;
  revisions: number;
  reopens: number;
  firstSubmissionApproved: boolean | null;
  bonusAwarded: boolean;
  bonus: number;
  deduction: number;
  net: number;
}

export function getReviewSummary(task: TaskItem): TaskReviewSummary {
  const bonus = toNumber(task.bonus_points);
  const deduction = toNumber(task.deduction_points);
  return {
    status: task.review_status ?? "not_submitted",
    submissions: task.submission_count ?? 0,
    reviews: task.review_count ?? 0,
    revisions: task.revision_count ?? 0,
    reopens: task.reopen_count ?? 0,
    firstSubmissionApproved: task.first_submission_approved ?? null,
    bonusAwarded: Boolean(task.first_submission_bonus_awarded),
    bonus,
    deduction,
    net: bonus - deduction,
  };
}

/**
 * Client-side PREVIEW of what a decision will score. The database function
 * `review_task` is authoritative and uses the same rules.
 */
export function previewDecisionPoints(
  task: TaskItem,
  decision: "approved" | "revision_required",
  settings: PerformanceSettings
): { bonus: number; deduction: number; isFirstSubmission: boolean; note: string } {
  const s = getReviewSummary(task);
  const isFirstSubmission =
    s.submissions === 1 && s.reviews === 0 && s.reopens === 0;

  if (decision === "approved") {
    if (isFirstSubmission && !s.bonusAwarded) {
      return {
        bonus: settings.first_submission_bonus,
        deduction: 0,
        isFirstSubmission,
        note: `Approved on first submission: +${formatPoints(
          settings.first_submission_bonus
        )} bonus (awarded once per task).`,
      };
    }
    return {
      bonus: 0,
      deduction: 0,
      isFirstSubmission,
      note: s.bonusAwarded
        ? "First-submission bonus was already awarded for this task."
        : "Not a first-submission approval, so no bonus applies.",
    };
  }

  const revisionNumber = s.revisions + 1;
  const chargeable = revisionNumber - settings.free_revisions;
  if (chargeable <= 0) {
    return {
      bonus: 0,
      deduction: 0,
      isFirstSubmission,
      note: `Revision #${revisionNumber} is within the ${settings.free_revisions} free revision${
        settings.free_revisions === 1 ? "" : "s"
      }: no deduction.`,
    };
  }

  let deduction =
    settings.deduction_mode === "escalating"
      ? settings.revision_deduction * chargeable
      : settings.revision_deduction;
  let capped = false;
  if (settings.max_deduction_per_task !== null) {
    const remaining = Math.max(0, settings.max_deduction_per_task - s.deduction);
    if (deduction > remaining) {
      deduction = remaining;
      capped = true;
    }
  }

  return {
    bonus: 0,
    deduction,
    isFirstSubmission,
    note: `Revision #${revisionNumber}: −${formatPoints(deduction)} point${
      deduction === 1 ? "" : "s"
    }${capped ? " (per-task cap reached)" : ""}.`,
  };
}
