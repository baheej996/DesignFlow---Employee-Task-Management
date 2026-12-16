"use client";

import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Settings,
  Trophy,
} from "lucide-react";
import { DesignerAvatar, PriorityBadge } from "./ui/Badges";
import {
  buildMonthlyReport,
  formatMonthLabel,
  localMonthKey,
  type DesignerMonthRow,
} from "@/lib/reviews/report";
import { formatPoints, toNumber } from "@/lib/reviews/scoring";
import type {
  Designer,
  PerformanceSettings,
  ReviewEvent,
  TaskItem,
} from "@/lib/types";

interface PerformanceReportProps {
  tasks: TaskItem[];
  designers: Designer[];
  events: ReviewEvent[];
  settings: PerformanceSettings;
  loadError: string | null;
}

const noopSubscribe = () => () => {};

const EVENT_LABELS: Record<ReviewEvent["event_type"], string> = {
  submission: "Submitted",
  approved: "Approved",
  revision_required: "Revision Required",
  reopened: "Reopened",
};

const EVENT_TONES: Record<ReviewEvent["event_type"], string> = {
  submission: "bg-sky-50 text-sky-700 border-sky-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  revision_required: "bg-amber-50 text-amber-800 border-amber-200",
  reopened: "bg-violet-50 text-violet-700 border-violet-200",
};

function shiftMonth(month: string, delta: number) {
  const [y, m] = month.split("-").map(Number);
  return localMonthKey(new Date(y, m - 1 + delta, 1));
}

function formatRate(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function formatDateTime(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function PerformanceReport({
  tasks,
  designers,
  events,
  settings,
  loadError,
}: PerformanceReportProps) {
  // Month buckets use the viewer's local time zone, so render after mount.
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const [month, setMonth] = useState(() => localMonthKey(new Date()));
  const [expanded, setExpanded] = useState<string | null>(null);

  const report = useMemo(
    () => buildMonthlyReport(month, designers, tasks, events),
    [month, designers, tasks, events]
  );

  function exportCsv() {
    const header = [
      "Team Member",
      "Tasks Assigned",
      "Tasks Completed",
      "Submissions",
      "Reviews",
      "Approvals",
      "Revisions",
      "Reopens",
      "First-Submission Approvals",
      "First-Pass Rate",
      "Bonus Points",
      "Deduction Points",
      "Net Points",
    ];
    const lines = report.rows.map((r) =>
      [
        r.name,
        r.tasksAssigned,
        r.tasksCompleted,
        r.submissions,
        r.reviews,
        r.approvals,
        r.revisions,
        r.reopens,
        r.firstSubmissionApprovals,
        formatRate(r.firstPassRate),
        formatPoints(r.bonus),
        formatPoints(r.deduction),
        formatPoints(r.net),
      ]
        .map(csvCell)
        .join(",")
    );

    const detailHeader = [
      "Date",
      "Team Member",
      "Task",
      "Category",
      "Event",
      "Round",
      "Review #",
      "Revision #",
      "First Submission",
      "Submission Date",
      "Feedback",
      "Bonus",
      "Deduction",
      "Recorded By",
    ];
    const detail = report.rows.flatMap((r) =>
      r.events.map((e) =>
        [
          new Date(e.occurred_at).toLocaleString(),
          r.name,
          e.task_description,
          e.task_priority,
          EVENT_LABELS[e.event_type],
          e.round_number,
          e.review_number ?? "",
          e.revision_number ?? "",
          e.is_first_submission ? "Yes" : "",
          e.submitted_at ? new Date(e.submitted_at).toLocaleString() : "",
          e.feedback ?? "",
          formatPoints(toNumber(e.bonus_points)),
          formatPoints(toNumber(e.deduction_points)),
          e.actor_name ?? "",
        ]
          .map(csvCell)
          .join(",")
      )
    );

    const csv = [
      `Monthly Team Performance Report - ${formatMonthLabel(month)}`,
      "",
      header.join(","),
      ...lines,
      "",
      "Review Records",
      detailHeader.join(","),
      ...detail,
    ].join("\n");

    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `team-performance-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const t = report.totals;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Monthly Team Performance
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Review outcomes, revision counts and points for each team member, from
            the permanent review history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setMonth((m) => shiftMonth(m, -1))}
              className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              aria-label="Report month"
              value={month}
              onChange={(e) => e.target.value && setMonth(e.target.value)}
              className="border-x border-slate-200 px-2 py-1.5 text-sm text-slate-800 focus:outline-none"
            />
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setMonth((m) => shiftMonth(m, 1))}
              className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!mounted}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="h-4 w-4 text-slate-500" />
            Export CSV
          </button>
          <Link
            href="/performance/settings"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700"
          >
            <Settings className="h-4 w-4" />
            Performance Settings
          </Link>
        </div>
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

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-800">Current scoring rules:</span>
        <span>
          First-submission approval{" "}
          <b className="text-emerald-700">+{formatPoints(settings.first_submission_bonus)}</b>
        </span>
        <span>
          Revision{" "}
          <b className="text-rose-700">−{formatPoints(settings.revision_deduction)}</b>{" "}
          ({settings.deduction_mode})
        </span>
        <span>{settings.free_revisions} free revision{settings.free_revisions === 1 ? "" : "s"}</span>
        <span>
          Cap:{" "}
          {settings.max_deduction_per_task === null
            ? "none"
            : `−${formatPoints(settings.max_deduction_per_task)} per task`}
        </span>
      </div>

      {!mounted ? (
        <div className="space-y-3">
          <div className="h-24 rounded-xl bg-slate-100 animate-pulse" />
          <div className="h-64 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-3">
            {[
              { label: "Reviews", value: t.reviews },
              { label: "Approvals", value: t.approvals, tone: "text-emerald-700" },
              { label: "Revisions", value: t.revisions, tone: "text-amber-700" },
              { label: "First-Pass Rate", value: formatRate(t.firstPassRate) },
              { label: "Bonus Points", value: `+${formatPoints(t.bonus)}`, tone: "text-emerald-700" },
              { label: "Deductions", value: `−${formatPoints(t.deduction)}`, tone: "text-rose-700" },
              {
                label: "Net Points",
                value: formatPoints(t.net, true),
                tone: t.net < 0 ? "text-rose-700" : t.net > 0 ? "text-emerald-700" : undefined,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-2.5 sm:p-4 max-sm:last:col-span-2"
              >
                <p className="text-[11px] leading-tight sm:text-xs font-medium text-slate-500">
                  {kpi.label}
                </p>
                <p className={`mt-1 text-lg sm:text-2xl font-semibold ${kpi.tone ?? "text-slate-900"}`}>
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center gap-x-2 gap-y-1">
              <Trophy className="h-4.5 w-4.5 text-amber-500" />
              <h2 className="text-sm font-semibold text-slate-900">
                {formatMonthLabel(month)}
              </h2>
              <span className="text-xs text-slate-500">
                <span className="max-sm:hidden">· </span>click a team member to see the review records
              </span>
            </div>

            {report.rows.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-slate-500">
                No team members or review activity for this month.
              </p>
            ) : (
              <>
              {/* Phones: one card per person, so no column is off-screen. */}
              <ul className="md:hidden divide-y divide-slate-100">
                <li className="bg-slate-50/80 px-4 py-3">
                  <div className="flex items-center justify-between gap-2 text-sm font-semibold text-slate-900">
                    <span>Team Total</span>
                    <NetPoints value={t.net} />
                  </div>
                  <MainResults row={t} />
                  <p className="mt-2 text-[11px] text-slate-500">
                    {t.submissions} submission{t.submissions === 1 ? "" : "s"} ·{" "}
                    {t.firstSubmissionApprovals} approved on first submission
                  </p>
                </li>
                {report.rows.map((row) => (
                  <DesignerCard
                    key={row.key}
                    row={row}
                    open={expanded === row.key}
                    onToggle={() => setExpanded((k) => (k === row.key ? null : row.key))}
                  />
                ))}
              </ul>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 pl-5 pr-3">Team Member</th>
                      <th className="py-3 px-3 text-right">Assigned</th>
                      <th className="py-3 px-3 text-right">Completed</th>
                      <th className="py-3 px-3 text-right">Submissions</th>
                      <th className="py-3 px-3 text-right">Reviews</th>
                      <th className="py-3 px-3 text-right">Approved</th>
                      <th className="py-3 px-3 text-right">Revisions</th>
                      <th className="py-3 px-3 text-right">1st-Sub. Approvals</th>
                      <th className="py-3 px-3 text-right">First-Pass</th>
                      <th className="py-3 px-3 text-right">Bonus</th>
                      <th className="py-3 px-3 text-right">Deductions</th>
                      <th className="py-3 pl-3 pr-5 text-right">Net</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((row) => (
                      <DesignerRow
                        key={row.key}
                        row={row}
                        open={expanded === row.key}
                        onToggle={() =>
                          setExpanded((k) => (k === row.key ? null : row.key))
                        }
                      />
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50/80 font-semibold text-slate-900">
                      <td className="py-3 pl-5 pr-3 text-xs uppercase tracking-wider text-slate-500">
                        Team Total
                      </td>
                      <td className="py-3 px-3 text-right">{t.tasksAssigned}</td>
                      <td className="py-3 px-3 text-right">{t.tasksCompleted}</td>
                      <td className="py-3 px-3 text-right">{t.submissions}</td>
                      <td className="py-3 px-3 text-right">{t.reviews}</td>
                      <td className="py-3 px-3 text-right">{t.approvals}</td>
                      <td className="py-3 px-3 text-right">{t.revisions}</td>
                      <td className="py-3 px-3 text-right">{t.firstSubmissionApprovals}</td>
                      <td className="py-3 px-3 text-right">{formatRate(t.firstPassRate)}</td>
                      <td className="py-3 px-3 text-right text-emerald-700">+{formatPoints(t.bonus)}</td>
                      <td className="py-3 px-3 text-right text-rose-700">−{formatPoints(t.deduction)}</td>
                      <td className="py-3 pl-3 pr-5 text-right">{formatPoints(t.net, true)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              </>
            )}
          </section>

          <p className="text-[11px] text-slate-500">
            Assigned / Completed count tasks by assignment month. Reviews, revisions
            and points count review records by the date they were recorded, credited
            to the team member the task belonged to at that time. First-pass rate =
            first-submission approvals ÷ first reviews in the month.
          </p>
        </>
      )}
    </div>
  );
}

type Results = Pick<
  DesignerMonthRow,
  "tasksAssigned" | "tasksCompleted" | "approvals" | "revisions" | "firstPassRate"
>;

function NetPoints({ value }: { value: number }) {
  return (
    <span
      className={`shrink-0 text-sm font-semibold ${
        value > 0 ? "text-emerald-700" : value < 0 ? "text-rose-700" : "text-slate-900"
      }`}
    >
      {formatPoints(value, true)} pts
    </span>
  );
}

function ResultGrid({
  items,
  className,
}: {
  items: { label: string; value: string | number; tone?: string }[];
  className: string;
}) {
  return (
    <dl className={`mt-2.5 grid gap-1.5 text-center ${className}`}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white px-1 py-1.5"
        >
          <dt className="text-[11px] leading-tight text-slate-500">{item.label}</dt>
          <dd className={`text-sm font-semibold ${item.tone ?? "text-slate-900"}`}>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function MainResults({ row }: { row: Results }) {
  return (
    <ResultGrid
      className="grid-cols-4"
      items={[
        { label: "Done", value: `${row.tasksCompleted}/${row.tasksAssigned}` },
        { label: "Approved", value: row.approvals, tone: "text-emerald-700" },
        { label: "Revisions", value: row.revisions, tone: "text-amber-700" },
        { label: "First-Pass", value: formatRate(row.firstPassRate) },
      ]}
    />
  );
}

/** A team member's month on phones; the rest of the numbers show when opened. */
function DesignerCard({
  row,
  open,
  onToggle,
}: {
  row: DesignerMonthRow;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <li className={open ? "bg-indigo-50/40" : ""}>
      <div className="cursor-pointer px-4 py-3" onClick={onToggle}>
        <button
          type="button"
          aria-expanded={open}
          className="flex w-full items-center gap-2 py-1 text-left cursor-pointer"
        >
          <DesignerAvatar name={row.name} color={row.color} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">
            {row.name}
            {!row.isActive ? (
              <span className="ml-1 text-[10px] text-slate-500">(archived)</span>
            ) : null}
          </span>
          <NetPoints value={row.net} />
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>
        <MainResults row={row} />
      </div>
      {open ? (
        <div className="px-4 pb-4">
          <ResultGrid
            className="grid-cols-3 !mt-0"
            items={[
              { label: "Submissions", value: row.submissions },
              { label: "Reviews", value: row.reviews },
              { label: "1st-Sub. Approvals", value: row.firstSubmissionApprovals },
              {
                label: "Bonus",
                value: row.bonus > 0 ? `+${formatPoints(row.bonus)}` : "0",
                tone: "text-emerald-700",
              },
              {
                label: "Deductions",
                value: row.deduction > 0 ? `−${formatPoints(row.deduction)}` : "0",
                tone: "text-rose-700",
              },
            ]}
          />
          {row.events.length === 0 ? (
            <p className="pt-3 text-xs text-slate-500">
              No review records for {row.name} this month.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {row.events.map((e) => {
                const bonus = toNumber(e.bonus_points);
                const deduction = toNumber(e.deduction_points);
                return (
                  <li key={e.id} className="space-y-1.5 px-3 py-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 break-words text-slate-800">{e.task_description}</p>
                      <span
                        className={`shrink-0 font-medium ${
                          bonus > 0
                            ? "text-emerald-700"
                            : deduction > 0
                              ? "text-rose-700"
                              : "text-slate-500"
                        }`}
                      >
                        {bonus > 0
                          ? `+${formatPoints(bonus)}`
                          : deduction > 0
                            ? `−${formatPoints(deduction)}`
                            : "0"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${EVENT_TONES[e.event_type]}`}
                      >
                        {EVENT_LABELS[e.event_type]}
                      </span>
                      {e.is_first_submission && e.event_type === "approved" ? (
                        <span className="text-[10px] font-medium text-indigo-600">
                          1st submission
                        </span>
                      ) : null}
                      <PriorityBadge priority={e.task_priority} />
                      {!e.task_id ? (
                        <span className="text-[10px] text-slate-500">(task deleted)</span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTime(e.occurred_at)} · Round {e.round_number}
                      {e.revision_number ? ` · Revision #${e.revision_number}` : ""}
                    </p>
                    {e.feedback ? (
                      <p className="whitespace-pre-wrap break-words text-slate-600">{e.feedback}</p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </li>
  );
}

function DesignerRow({
  row,
  open,
  onToggle,
}: {
  row: DesignerMonthRow;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition-colors ${
          open ? "bg-indigo-50/40" : "hover:bg-slate-50/70"
        }`}
      >
        <td className="py-3 pl-5 pr-3">
          <div className="flex items-center gap-2">
            <ChevronDown
              className={`h-4 w-4 text-slate-400 transition-transform ${
                open ? "rotate-0" : "-rotate-90"
              }`}
            />
            <DesignerAvatar name={row.name} color={row.color} />
            <span className="font-medium text-slate-900">{row.name}</span>
            {!row.isActive ? (
              <span className="text-[10px] text-slate-400">(archived)</span>
            ) : null}
          </div>
        </td>
        <td className="py-3 px-3 text-right text-slate-700">{row.tasksAssigned}</td>
        <td className="py-3 px-3 text-right text-slate-700">{row.tasksCompleted}</td>
        <td className="py-3 px-3 text-right text-slate-700">{row.submissions}</td>
        <td className="py-3 px-3 text-right text-slate-700">{row.reviews}</td>
        <td className="py-3 px-3 text-right text-emerald-700">{row.approvals}</td>
        <td className="py-3 px-3 text-right text-amber-700">{row.revisions}</td>
        <td className="py-3 px-3 text-right text-slate-700">{row.firstSubmissionApprovals}</td>
        <td className="py-3 px-3 text-right text-slate-700">{formatRate(row.firstPassRate)}</td>
        <td className="py-3 px-3 text-right text-emerald-700">
          {row.bonus > 0 ? `+${formatPoints(row.bonus)}` : "0"}
        </td>
        <td className="py-3 px-3 text-right text-rose-700">
          {row.deduction > 0 ? `−${formatPoints(row.deduction)}` : "0"}
        </td>
        <td
          className={`py-3 pl-3 pr-5 text-right font-semibold ${
            row.net > 0 ? "text-emerald-700" : row.net < 0 ? "text-rose-700" : "text-slate-900"
          }`}
        >
          {formatPoints(row.net, true)}
        </td>
      </tr>
      {open ? (
        <tr className="bg-slate-50/60">
          <td colSpan={12} className="px-5 py-3">
            {row.events.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">
                No review records for {row.name} this month.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2 pl-3 pr-2">Date</th>
                      <th className="py-2 px-2">Task</th>
                      <th className="py-2 px-2">Event</th>
                      <th className="py-2 px-2">Round</th>
                      <th className="py-2 px-2">Feedback</th>
                      <th className="py-2 pl-2 pr-3 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {row.events.map((e) => {
                      const bonus = toNumber(e.bonus_points);
                      const deduction = toNumber(e.deduction_points);
                      return (
                        <tr key={e.id} className="align-top">
                          <td className="py-2 pl-3 pr-2 whitespace-nowrap text-slate-600">
                            {formatDateTime(e.occurred_at)}
                          </td>
                          <td className="py-2 px-2 min-w-[180px]">
                            <p className="text-slate-800">{e.task_description}</p>
                            <div className="mt-1 flex items-center gap-1.5">
                              <PriorityBadge priority={e.task_priority} />
                              {!e.task_id ? (
                                <span className="text-[10px] text-slate-400">(task deleted)</span>
                              ) : null}
                            </div>
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${EVENT_TONES[e.event_type]}`}
                            >
                              {EVENT_LABELS[e.event_type]}
                            </span>
                            {e.is_first_submission && e.event_type === "approved" ? (
                              <span className="ml-1 text-[10px] font-medium text-indigo-600">
                                1st submission
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap text-slate-600">
                            R{e.round_number}
                            {e.revision_number ? ` · Rev #${e.revision_number}` : ""}
                          </td>
                          <td className="py-2 px-2 text-slate-600 max-w-[320px] whitespace-pre-wrap">
                            {e.feedback || <span className="text-slate-300">—</span>}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right whitespace-nowrap font-medium">
                            {bonus > 0 ? (
                              <span className="text-emerald-700">+{formatPoints(bonus)}</span>
                            ) : deduction > 0 ? (
                              <span className="text-rose-700">−{formatPoints(deduction)}</span>
                            ) : (
                              <span className="text-slate-300">0</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </td>
        </tr>
      ) : null}
    </>
  );
}
