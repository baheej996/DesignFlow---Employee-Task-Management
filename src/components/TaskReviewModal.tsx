"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  MessageSquareText,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  DesignerAvatar,
  DueDateBadge,
  ItemCountBadge,
  PriorityBadge,
  ReviewStatusBadge,
} from "./ui/Badges";
import { getItemCount, getTaskText } from "@/lib/types";
import {
  formatPoints,
  getReviewSummary,
  previewDecisionPoints,
  toNumber,
} from "@/lib/reviews/scoring";
import type {
  PerformanceSettings,
  ReviewEvent,
  TaskItem,
} from "@/lib/types";

interface TaskReviewModalProps {
  task: TaskItem;
  onClose: () => void;
  onTaskUpdated: (task: TaskItem, message: string, title?: string) => void;
}

interface ReviewBundle {
  task: TaskItem;
  events: ReviewEvent[];
  settings: PerformanceSettings;
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatAssignedDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function toLocalInputValue(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const EVENT_META: Record<
  ReviewEvent["event_type"],
  { label: string; icon: typeof Send; ring: string; text: string }
> = {
  submission: {
    label: "Work Submitted",
    icon: Send,
    ring: "bg-sky-100 text-sky-700 ring-sky-200",
    text: "text-sky-800",
  },
  approved: {
    label: "Approved",
    icon: CheckCircle2,
    ring: "bg-emerald-100 text-emerald-700 ring-emerald-200",
    text: "text-emerald-800",
  },
  revision_required: {
    label: "Revision Required",
    icon: MessageSquareText,
    ring: "bg-amber-100 text-amber-700 ring-amber-200",
    text: "text-amber-800",
  },
  reopened: {
    label: "Reopened by Manager",
    icon: RotateCcw,
    ring: "bg-violet-100 text-violet-700 ring-violet-200",
    text: "text-violet-800",
  },
};

export function TaskReviewModal({
  task: initialTask,
  onClose,
  onTaskUpdated,
}: TaskReviewModalProps) {
  const [bundle, setBundle] = useState<ReviewBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [submittedAt, setSubmittedAt] = useState(() =>
    toLocalInputValue(new Date())
  );
  const [submissionNotes, setSubmissionNotes] = useState("");
  const [pendingDecision, setPendingDecision] = useState<
    "approved" | "revision_required" | null
  >(null);
  const [feedback, setFeedback] = useState("");
  const [reopenReason, setReopenReason] = useState("");
  const [showReopen, setShowReopen] = useState(false);

  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editFeedback, setEditFeedback] = useState("");
  const [editSubmittedAt, setEditSubmittedAt] = useState("");
  const [editOriginalSubmittedAt, setEditOriginalSubmittedAt] = useState("");
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(
    null
  );

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const response = await fetch(`/api/tasks/${initialTask.id}/reviews`, {
          cache: "no-store",
        });
        const data = (await response.json()) as Partial<ReviewBundle> & {
          error?: string;
        };
        if (cancelled) return;
        if (!response.ok || !data.task) {
          setLoadError(data.error || "Failed to load review history.");
        } else {
          setBundle(data as ReviewBundle);
        }
      } catch {
        if (!cancelled) setLoadError("Network error while loading review history.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [initialTask.id]);

  const task = bundle?.task ?? initialTask;
  const summary = getReviewSummary(task);
  const events = useMemo(() => bundle?.events ?? [], [bundle]);

  const approvePreview = useMemo(
    () =>
      bundle ? previewDecisionPoints(task, "approved", bundle.settings) : null,
    [bundle, task]
  );
  const revisionPreview = useMemo(
    () =>
      bundle
        ? previewDecisionPoints(task, "revision_required", bundle.settings)
        : null,
    [bundle, task]
  );

  async function runRequest(
    method: "POST" | "PATCH" | "DELETE",
    payload: Record<string, unknown>,
    successMessage: string,
    toastTitle = "Review Recorded"
  ) {
    setSaving(true);
    setActionError(null);
    try {
      const response = await fetch(`/api/tasks/${task.id}/reviews`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as Partial<ReviewBundle> & {
        error?: string;
      };
      if (!response.ok || !data.task) {
        setActionError(data.error || "The review action failed.");
        return false;
      }
      setBundle(data as ReviewBundle);
      onTaskUpdated(data.task, successMessage, toastTitle);
      return true;
    } catch {
      setActionError("Network error. Nothing was recorded; please try again.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function runAction(
    payload: Record<string, unknown>,
    successMessage: string
  ) {
    return runRequest("POST", payload, successMessage, "Review Recorded");
  }

  function startEditingEvent(event: ReviewEvent) {
    setActionError(null);
    setConfirmDeleteEventId(null);
    setEditingEventId(event.id);
    setEditFeedback(event.feedback ?? "");
    if (event.event_type === "submission") {
      const localVal = toLocalInputValue(
        new Date(event.submitted_at ?? event.occurred_at)
      );
      setEditSubmittedAt(localVal);
      setEditOriginalSubmittedAt(localVal);
    } else {
      setEditSubmittedAt("");
      setEditOriginalSubmittedAt("");
    }
  }

  async function handleSaveEventEdit(event: ReviewEvent) {
    if (event.event_type === "revision_required" && !editFeedback.trim()) {
      setActionError("Feedback is required when requesting a revision.");
      return;
    }
    if (event.event_type === "reopened" && !editFeedback.trim()) {
      setActionError("Please give a reason for reopening this task.");
      return;
    }

    let submittedAtIso: string | null = null;
    if (
      event.event_type === "submission" &&
      editSubmittedAt !== editOriginalSubmittedAt
    ) {
      const parsed = new Date(editSubmittedAt);
      if (Number.isNaN(parsed.getTime())) {
        setActionError("Please choose a valid submission date and time.");
        return;
      }
      submittedAtIso = parsed.toISOString();
    }

    const ok = await runRequest(
      "PATCH",
      {
        eventId: event.id,
        feedback: editFeedback,
        ...(submittedAtIso ? { submittedAt: submittedAtIso } : {}),
      },
      `${EVENT_META[event.event_type].label} (Round ${event.round_number}) updated.`,
      "Review Updated"
    );
    if (ok) {
      setEditingEventId(null);
    }
  }

  async function handleUndoLast() {
    if (events.length === 0) return;
    const latest = events[events.length - 1];
    setEditingEventId(null);
    setConfirmDeleteEventId(null);
    const ok = await runRequest(
      "POST",
      { action: "undo" },
      `Undid ${EVENT_META[latest.event_type].label} (Round ${latest.round_number}).`,
      "Action Undone"
    );
    if (ok) {
      setShowReopen(false);
      setSubmittedAt(toLocalInputValue(new Date()));
    }
  }

  async function handleDeleteEvent(event: ReviewEvent, laterCount: number) {
    setEditingEventId(null);
    const message =
      laterCount > 0
        ? `Deleted ${EVENT_META[event.event_type].label} (Round ${event.round_number}) and ${laterCount} later dependent record${
            laterCount === 1 ? "" : "s"
          }.`
        : `Deleted ${EVENT_META[event.event_type].label} (Round ${event.round_number}).`;

    const ok = await runRequest(
      "DELETE",
      { eventId: event.id },
      message,
      "Review Record Deleted"
    );
    if (ok) {
      setConfirmDeleteEventId(null);
      setShowReopen(false);
      setSubmittedAt(toLocalInputValue(new Date()));
    }
  }

  async function handleSubmitWork(e: React.FormEvent) {
    e.preventDefault();
    const date = new Date(submittedAt);
    if (Number.isNaN(date.getTime())) {
      setActionError("Please choose a valid submission date and time.");
      return;
    }
    const ok = await runAction(
      {
        action: "submit",
        submittedAt: date.toISOString(),
        notes: submissionNotes,
      },
      `Submission round ${summary.submissions + 1} recorded.`
    );
    if (ok) {
      setSubmissionNotes("");
      setFeedback("");
    }
  }

  async function handleReview(decision: "approved" | "revision_required") {
    if (decision === "revision_required" && !feedback.trim()) {
      setActionError(
        "Enter feedback describing what needs to change before requesting a revision."
      );
      document.getElementById("review-feedback")?.focus();
      return;
    }
    setPendingDecision(decision);
    const ok = await runAction(
      { action: "review", decision, feedback },
      decision === "approved"
        ? "Work approved. Final approval recorded."
        : "Revision requested. Feedback saved to the review history."
    );
    setPendingDecision(null);
    if (ok) {
      setFeedback("");
      setSubmittedAt(toLocalInputValue(new Date()));
    }
  }

  async function handleReopen(e: React.FormEvent) {
    e.preventDefault();
    if (!reopenReason.trim()) {
      setActionError("Please give a reason for reopening this task.");
      return;
    }
    const ok = await runAction(
      { action: "reopen", reason: reopenReason },
      "Task reopened for further review."
    );
    if (ok) {
      setReopenReason("");
      setShowReopen(false);
      setSubmittedAt(toLocalInputValue(new Date()));
    }
  }

  const designerName = task.designer?.name ?? "Unknown Member";
  const canSubmit =
    summary.status === "not_submitted" ||
    summary.status === "revision_required" ||
    summary.status === "reopened";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="task-review-title"
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-indigo-600">
              <ClipboardCheck className="h-4 w-4" />
              Task Review
            </div>
            <h3
              id="task-review-title"
              className="mt-1 text-base font-semibold text-slate-900 leading-snug"
            >
              {task.title?.trim() || getTaskText(task)}
            </h3>
            {task.title?.trim() && task.description.trim() ? (
              <p className="mt-1 text-sm text-slate-600 leading-snug whitespace-pre-line">
                {task.description}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <DesignerAvatar
                  name={designerName}
                  color={task.designer?.color_token ?? "indigo"}
                />
                {designerName}
              </span>
              <span className="text-slate-300">•</span>
              <span>Assigned {formatAssignedDate(task.assigned_date)}</span>
              <PriorityBadge priority={task.priority} />
              <ItemCountBadge count={getItemCount(task)} />
              <DueDateBadge task={task} />
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Separate statuses */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Completion Status
              </p>
              <p className="mt-1.5">
                <span
                  className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${
                    task.is_completed
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {task.is_completed ? "Completed" : "Pending"}
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Review / Final Approval
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <ReviewStatusBadge status={summary.status} size="md" />
                {summary.status === "approved" && task.approved_at ? (
                  <span className="text-xs text-slate-500">
                    {formatDateTime(task.approved_at)}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              { label: "Submissions", value: summary.submissions },
              { label: "Review Count", value: summary.reviews },
              { label: "Revision Count", value: summary.revisions },
              {
                label: "1st-Submission Approval",
                value:
                  summary.firstSubmissionApproved === null
                    ? "—"
                    : summary.firstSubmissionApproved
                    ? "Yes"
                    : "No",
              },
              {
                label: "Bonus",
                value: formatPoints(summary.bonus, true),
                tone: summary.bonus > 0 ? "text-emerald-700" : undefined,
              },
              {
                label: "Deductions",
                value:
                  summary.deduction > 0
                    ? `−${formatPoints(summary.deduction)}`
                    : "0",
                tone: summary.deduction > 0 ? "text-rose-700" : undefined,
              },
              {
                label: "Net Points",
                value: formatPoints(summary.net, true),
                tone:
                  summary.net > 0
                    ? "text-emerald-700"
                    : summary.net < 0
                    ? "text-rose-700"
                    : undefined,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2"
              >
                <p className="text-[10px] font-medium text-slate-500 leading-tight">
                  {item.label}
                </p>
                <p
                  className={`mt-1 text-base font-semibold ${
                    item.tone ?? "text-slate-900"
                  }`}
                >
                  {item.value}
                </p>
              </div>
            ))}
          </div>

          {loadError ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
            >
              <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />
              <span className="text-xs">{loadError}</span>
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="flex items-start justify-between gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />
                <span className="text-xs">{actionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="rounded p-0.5 opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Action panel */}
          {bundle && !loadError ? (
            <section className="rounded-xl border border-indigo-200 bg-indigo-50/30 p-4">
              {canSubmit ? (
                <form onSubmit={handleSubmitWork} className="space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {summary.submissions > 0 ? "Record Resubmission" : "Record Submission"}{" "}
                      — Round {summary.submissions + 1}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {summary.status === "revision_required"
                        ? "Log the team member's revised work. Earlier rounds stay in the history unchanged."
                        : summary.status === "reopened"
                        ? "This task was reopened. Log the team member's new submission to review it again."
                        : "Log when the team member submitted the work for review."}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-[220px_1fr] gap-3">
                    <div>
                      <label
                        htmlFor="review-submitted-at"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Submission Date & Time
                      </label>
                      <input
                        id="review-submitted-at"
                        type="datetime-local"
                        required
                        value={submittedAt}
                        max={toLocalInputValue(new Date())}
                        onChange={(e) => setSubmittedAt(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="review-submission-notes"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Submission Notes{" "}
                        <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        id="review-submission-notes"
                        type="text"
                        value={submissionNotes}
                        onChange={(e) => setSubmissionNotes(e.target.value)}
                        placeholder="e.g. File link, version, or team member's note"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="h-4 w-4" />
                      {saving
                        ? "Saving..."
                        : summary.submissions > 0
                        ? "Record Resubmission"
                        : "Record Submission"}
                    </button>
                  </div>
                </form>
              ) : summary.status === "submitted" ? (
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {summary.submissions > 1 ? "Review Resubmission" : "Review Submission"}{" "}
                      — Round {summary.submissions}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Submitted {formatDateTime(task.last_submitted_at)}. This
                      will be review #{summary.reviews + 1}.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="review-feedback"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Review Feedback / Comments{" "}
                      <span className="font-normal text-slate-400">
                        (required for Revision Required, optional for Approve)
                      </span>
                    </label>
                    <textarea
                      id="review-feedback"
                      rows={3}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="Comments for the team member, or what needs to change..."
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>

                  {approvePreview && revisionPreview ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-emerald-800">
                        <Award className="h-4 w-4 shrink-0 mt-px" />
                        <span>
                          <b>If approved:</b> {approvePreview.note}
                        </span>
                      </div>
                      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-amber-900">
                        <MessageSquareText className="h-4 w-4 shrink-0 mt-px" />
                        <span>
                          <b>If revision required:</b> {revisionPreview.note}
                        </span>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                    <Link
                      href="/performance/settings"
                      className="text-[11px] text-slate-500 underline underline-offset-2 hover:text-indigo-600"
                    >
                      Scoring rules
                    </Link>
                    <div className="grid grid-cols-2 gap-2 sm:flex">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleReview("revision_required")}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                      >
                        <MessageSquareText className="h-4 w-4" />
                        {pendingDecision === "revision_required"
                          ? "Saving..."
                          : "Revision Required"}
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleReview("approved")}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {pendingDecision === "approved" ? "Saving..." : "Approve"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : summary.status === "approved" ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        Final approval recorded
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Approved tasks are locked against further reviews. Reopen
                        the task only if more work is genuinely needed.
                      </p>
                    </div>
                  </div>
                  {showReopen ? (
                    <form onSubmit={handleReopen} className="space-y-2">
                      <label
                        htmlFor="review-reopen-reason"
                        className="block text-xs font-medium text-slate-700"
                      >
                        Reason for reopening <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        id="review-reopen-reason"
                        rows={2}
                        required
                        value={reopenReason}
                        onChange={(e) => setReopenReason(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowReopen(false)}
                          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-700 disabled:opacity-50 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {saving ? "Reopening..." : "Confirm Reopen"}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => setShowReopen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-white px-3 py-1.5 text-xs font-medium text-violet-700 hover:bg-violet-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reopen for Review
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* History */}
          <section>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold text-slate-900">
                  Review History
                </h4>
                <span className="text-[11px] text-slate-500">
                  Oldest first
                </span>
              </div>

              {events.length > 0 ? (
                <button
                  type="button"
                  disabled={saving || loading}
                  onClick={handleUndoLast}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Undo2 className="h-3.5 w-3.5 text-slate-500" />
                  Undo Last Action
                </button>
              ) : null}
            </div>

            {loading ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <div
                    key={i}
                    className="h-16 rounded-xl bg-slate-100 animate-pulse"
                  />
                ))}
              </div>
            ) : events.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-xs text-slate-500">
                No submissions or reviews recorded for this task yet.
              </div>
            ) : (
              <ol className="relative space-y-3 before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                {events.map((event, index) => {
                  const meta = EVENT_META[event.event_type];
                  const Icon = meta.icon;
                  const bonus = toNumber(event.bonus_points);
                  const deduction = toNumber(event.deduction_points);
                  const isReview =
                    event.event_type === "approved" ||
                    event.event_type === "revision_required";
                  const isEditing = editingEventId === event.id;
                  const isDeleting = confirmDeleteEventId === event.id;
                  const laterCount = events.length - 1 - index;

                  return (
                    <li key={event.id} className="relative flex gap-3">
                      <span
                        className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-white ${meta.ring}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="flex-1 min-w-0 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <p className={`text-sm font-semibold ${meta.text}`}>
                            {meta.label}
                            <span className="ml-2 text-[11px] font-medium text-slate-500">
                              Round {event.round_number}
                              {isReview && event.review_number
                                ? ` · Review #${event.review_number}`
                                : ""}
                              {event.revision_number
                                ? ` · Revision #${event.revision_number}`
                                : ""}
                            </span>
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-slate-500">
                              {formatDateTime(event.occurred_at)}
                            </span>
                            {!isEditing && !isDeleting ? (
                              <div className="flex items-center gap-0.5 ml-1">
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => startEditingEvent(event)}
                                  title="Edit record"
                                  aria-label={`Edit ${meta.label} Round ${event.round_number}`}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-40 cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => {
                                    setEditingEventId(null);
                                    setConfirmDeleteEventId(event.id);
                                  }}
                                  title="Delete record"
                                  aria-label={`Delete ${meta.label} Round ${event.round_number}`}
                                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {isReview && event.submitted_at ? (
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Submission dated {formatDateTime(event.submitted_at)}
                          </p>
                        ) : null}

                        {isEditing ? (
                          <div className="mt-2.5 space-y-2.5 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
                            {event.event_type === "submission" ? (
                              <div>
                                <label
                                  htmlFor={`edit-submitted-at-${event.id}`}
                                  className="block text-[11px] font-medium text-slate-700 mb-1"
                                >
                                  Submission Date &amp; Time
                                </label>
                                <input
                                  id={`edit-submitted-at-${event.id}`}
                                  type="datetime-local"
                                  required
                                  value={editSubmittedAt}
                                  max={toLocalInputValue(new Date())}
                                  onChange={(e) =>
                                    setEditSubmittedAt(e.target.value)
                                  }
                                  className="w-full sm:w-60 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                                />
                              </div>
                            ) : null}

                            <div>
                              <label
                                htmlFor={`edit-feedback-${event.id}`}
                                className="block text-[11px] font-medium text-slate-700 mb-1"
                              >
                                {event.event_type === "submission"
                                  ? "Submission Notes (optional)"
                                  : event.event_type === "reopened"
                                  ? "Reason for Reopening (required)"
                                  : event.event_type === "revision_required"
                                  ? "Revision Feedback (required)"
                                  : "Review Comments (optional)"}
                              </label>
                              <textarea
                                id={`edit-feedback-${event.id}`}
                                rows={2}
                                value={editFeedback}
                                onChange={(e) => setEditFeedback(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                              />
                            </div>

                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setEditingEventId(null)}
                                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleSaveEventEdit(event)}
                                className="rounded-md bg-indigo-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                              >
                                {saving ? "Saving..." : "Save Changes"}
                              </button>
                            </div>
                          </div>
                        ) : event.feedback ? (
                          <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                            {event.feedback}
                          </p>
                        ) : isReview ? (
                          <p className="mt-1.5 text-xs italic text-slate-400">
                            No feedback provided.
                          </p>
                        ) : null}

                        {isDeleting ? (
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                            <span>
                              {laterCount > 0
                                ? `Delete this record and ${laterCount} later dependent record${
                                    laterCount === 1 ? "" : "s"
                                  }?`
                                : "Delete this review record?"}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setConfirmDeleteEventId(null)}
                                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  handleDeleteEvent(event, laterCount)
                                }
                                className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                              >
                                {saving ? "Deleting..." : "Confirm Delete"}
                              </button>
                            </div>
                          </div>
                        ) : null}

                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {event.is_first_submission && isReview ? (
                            <span className="rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 font-medium text-indigo-700">
                              First submission
                            </span>
                          ) : null}
                          {bonus > 0 ? (
                            <span className="rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-semibold text-emerald-700">
                              +{formatPoints(bonus)} bonus
                            </span>
                          ) : null}
                          {deduction > 0 ? (
                            <span className="rounded bg-rose-50 border border-rose-200 px-1.5 py-0.5 font-semibold text-rose-700">
                              −{formatPoints(deduction)} deduction
                            </span>
                          ) : null}
                          {event.actor_name ? (
                            <span className="text-slate-400">
                              {event.event_type === "submission"
                                ? "Logged by"
                                : "By"}{" "}
                              {event.actor_name}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
