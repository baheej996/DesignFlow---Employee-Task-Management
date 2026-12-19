"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Eye, FileDown, ExternalLink, User, X } from "lucide-react";
import { SendToPortal } from "./SendToPortal";
import { PriorityBadge } from "./ui/Badges";
import {
  formatReportTask,
  formatTaskRowDate,
  prepareDailyWorkReportData,
  type WorkReportOptions,
} from "@/lib/pdf/daily-work-report";
import type { Designer, TaskItem, TaskPriority } from "@/lib/types";

interface ExportDailyReportModalProps {
  tasks: TaskItem[];
  /** Earliest date present in `tasks`; null when the full history is loaded. */
  loadedFrom?: string | null;
  designers: Designer[];
  onClose: () => void;
  onExported: (info: {
    periodLabel: string;
    designerName: string | null;
    exportedCount: number;
    filename: string;
  }) => void;
  onError: (message: string) => void;
}

function toDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

type RangePreset =
  | "today"
  | "yesterday"
  | "this-week"
  | "last-7-days"
  | "this-month"
  | "last-month"
  | "custom";

const RANGE_PRESETS: Array<{ value: RangePreset; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this-week", label: "This week" },
  { value: "last-7-days", label: "Last 7 days" },
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "custom", label: "Custom range" },
];

function getPresetRange(
  preset: Exclude<RangePreset, "custom">
): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (preset) {
    case "today":
      return { start: toDateString(now), end: toDateString(now) };
    case "yesterday": {
      const yd = new Date(y, m, d - 1);
      return { start: toDateString(yd), end: toDateString(yd) };
    }
    case "this-week": {
      // Week starts on Monday.
      const offset = (now.getDay() + 6) % 7;
      return {
        start: toDateString(new Date(y, m, d - offset)),
        end: toDateString(now),
      };
    }
    case "last-7-days":
      return {
        start: toDateString(new Date(y, m, d - 6)),
        end: toDateString(now),
      };
    case "this-month":
      return {
        start: toDateString(new Date(y, m, 1)),
        end: toDateString(now),
      };
    case "last-month":
      return {
        start: toDateString(new Date(y, m - 1, 1)),
        end: toDateString(new Date(y, m, 0)),
      };
  }
}

const FIELD_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

const PREVIEW_CATEGORY_CELL: Record<TaskPriority, string> = {
  Major: "bg-rose-100 text-rose-800",
  Complex: "bg-amber-100 text-amber-800",
  Standard: "bg-sky-100 text-sky-800",
  Routine: "bg-slate-100 text-slate-700",
};

export function ExportDailyReportModal({
  tasks: localTasks,
  loadedFrom = null,
  designers,
  onClose,
  onExported,
  onError,
}: ExportDailyReportModalProps) {
  const [preset, setPreset] = useState<RangePreset>("today");
  const [startDate, setStartDate] = useState<string>(
    () => getPresetRange("today").start
  );
  const [endDate, setEndDate] = useState<string>(
    () => getPresetRange("today").end
  );
  const [designerId, setDesignerId] = useState<string>("");
  const [exporting, setExporting] = useState(false);
  const [openingTab, setOpeningTab] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !exporting && !sending) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, exporting, sending]);

  const selectedDesigner = designerId
    ? designers.find((d) => d.id === designerId) ?? null
    : null;

  const options = useMemo<WorkReportOptions>(
    () => ({
      startDate,
      endDate,
      designerId: designerId || null,
      designerName: selectedDesigner?.name ?? null,
    }),
    [startDate, endDate, designerId, selectedDesigner]
  );

  // Ranges reaching back before the dashboard's loaded window are fetched
  // from the server so the report is never missing older tasks.
  const rangeStart = startDate <= endDate ? startDate : endDate;
  const rangeEnd = startDate <= endDate ? endDate : startDate;
  const needsServer = Boolean(
    loadedFrom && startDate && endDate && rangeStart < loadedFrom
  );
  const rangeKey = `${rangeStart}|${rangeEnd}`;
  const [remote, setRemote] = useState<{
    key: string;
    tasks: TaskItem[] | null;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    if (!needsServer) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      // Tasks assigned in the period (for the pending note), and tasks completed
      // in it, between local midnights, whenever they were assigned.
      const [sy, sm, sd] = rangeStart.split("-").map(Number);
      const [ey, em, ed] = rangeEnd.split("-").map(Number);
      const completedFrom = new Date(sy, sm - 1, sd).toISOString();
      const completedTo = new Date(ey, em - 1, ed + 1).toISOString();
      const load = async (query: string) => {
        const response = await fetch(`/api/tasks?${query}`, {
          signal: controller.signal,
        });
        const payload = (await response.json()) as {
          tasks?: TaskItem[];
          error?: string;
        };
        if (!response.ok || !payload.tasks) {
          throw new Error(payload.error || "Failed to load tasks for this period.");
        }
        return payload.tasks;
      };
      try {
        const [assigned, completed] = await Promise.all([
          load(`from=${rangeStart}&to=${rangeEnd}`),
          load(
            `completedFrom=${encodeURIComponent(completedFrom)}&completedTo=${encodeURIComponent(
              completedTo
            )}`
          ),
        ]);
        const ids = new Set(assigned.map((t) => t.id));
        setRemote({
          key: rangeKey,
          tasks: [...assigned, ...completed.filter((t) => !ids.has(t.id))],
          error: null,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setRemote({
          key: rangeKey,
          tasks: null,
          error: err instanceof Error ? err.message : "Failed to load tasks.",
        });
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [needsServer, rangeKey, rangeStart, rangeEnd]);

  const remoteForRange = remote?.key === rangeKey ? remote : null;
  const tasks = useMemo<TaskItem[]>(
    () => (needsServer ? remoteForRange?.tasks ?? [] : localTasks),
    [needsServer, remoteForRange, localTasks]
  );
  const loadingRemote = needsServer && !remoteForRange;
  const remoteError = needsServer ? remoteForRange?.error ?? null : null;

  const report = useMemo(
    () => prepareDailyWorkReportData(options, tasks),
    [tasks, options]
  );

  // Active designers first (as given), then inactive ones.
  const sortedDesigners = useMemo(
    () => [
      ...designers.filter((d) => d.is_active),
      ...designers.filter((d) => !d.is_active),
    ],
    [designers]
  );

  function handlePresetChange(value: RangePreset) {
    setPreset(value);
    if (value !== "custom") {
      const range = getPresetRange(value);
      setStartDate(range.start);
      setEndDate(range.end);
    }
  }

  function handleStartChange(value: string) {
    setPreset("custom");
    setStartDate(value);
    if (value && endDate && value > endDate) setEndDate(value);
  }

  function handleEndChange(value: string) {
    setPreset("custom");
    setEndDate(value);
    if (value && startDate && value < startDate) setStartDate(value);
  }

  const datesValid = Boolean(startDate && endDate) && !loadingRemote && !remoteError;

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    if (!datesValid) {
      onError(
        remoteError ??
          (loadingRemote
            ? "Still loading tasks for this period. Please wait a moment."
            : "Please select a start and end date to export.")
      );
      return;
    }

    setExporting(true);
    try {
      const { generateDailyWorkReportPdf } = await import(
        "@/lib/pdf/daily-work-report"
      );
      const result = await generateDailyWorkReportPdf({
        options,
        tasks,
      });

      onExported({
        periodLabel: report.formattedDate,
        designerName: report.designerName,
        exportedCount: result.exportedCount,
        filename: result.filename,
      });
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Failed to generate PDF report."
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleOpenPdfTab() {
    if (!datesValid) return;
    setOpeningTab(true);
    try {
      const { createDailyWorkReportPdfBlobUrl } = await import(
        "@/lib/pdf/daily-work-report"
      );
      const { blobUrl } = await createDailyWorkReportPdfBlobUrl({
        options,
        tasks,
      });
      window.open(blobUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Failed to open PDF preview."
      );
    } finally {
      setOpeningTab(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-3 sm:p-4"
      onClick={() => {
        if (!exporting && !sending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-pdf-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92dvh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2
              id="export-pdf-title"
              className="text-base font-semibold text-slate-900"
            >
              Export Work Report (PDF)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Choose a period and team member to preview the report before
              downloading.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting || sending}
            onClick={onClose}
            aria-label="Close popup"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={handleExport}
          className="flex-1 flex flex-col min-h-0"
        >
          {/* On phones the options and preview scroll together, so the buttons always fit. */}
          <div className="flex-1 min-h-0 overflow-y-auto sm:contents">
          {/* Controls & Summary */}
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/60 space-y-3 shrink-0">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="max-sm:col-span-2">
                <label
                  htmlFor="export-report-designer"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Team Member
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    id="export-report-designer"
                    value={designerId}
                    onChange={(e) => setDesignerId(e.target.value)}
                    className={`${FIELD_CLASS} pl-9`}
                  >
                    <option value="">All team members</option>
                    {sortedDesigners.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                        {d.is_active ? "" : " (inactive)"}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="max-sm:col-span-2">
                <label
                  htmlFor="export-report-preset"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Period
                </label>
                <div className="relative">
                  <Calendar className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <select
                    id="export-report-preset"
                    value={preset}
                    onChange={(e) =>
                      handlePresetChange(e.target.value as RangePreset)
                    }
                    className={`${FIELD_CLASS} pl-9`}
                  >
                    {RANGE_PRESETS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="export-report-start"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  From
                </label>
                <input
                  id="export-report-start"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => handleStartChange(e.target.value)}
                  className={`${FIELD_CLASS} px-3`}
                />
              </div>

              <div>
                <label
                  htmlFor="export-report-end"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  To
                </label>
                <input
                  id="export-report-end"
                  type="date"
                  required
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => handleEndChange(e.target.value)}
                  className={`${FIELD_CLASS} px-3`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-500">
                Tasks are listed on the day they were completed. Set the same From
                and To date for a single-day report.
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {report.countsByPriority.map(({ priority, count }) => (
                  <div
                    key={priority}
                    className="inline-flex items-center gap-1 rounded-full bg-white border border-slate-200 pr-2 py-0.5 pl-0.5 text-[11px] font-medium text-slate-700"
                  >
                    <PriorityBadge priority={priority} />
                    <span>{count}</span>
                  </div>
                ))}
              </div>
            </div>

            {report.pendingExcludedCount > 0 ? (
              <p className="text-[11px] text-slate-500">
                Note: {report.pendingExcludedCount} pending task
                {report.pendingExcludedCount === 1 ? "" : "s"}{" "}
                {report.isRange ? "assigned in this period" : "assigned on this date"}{" "}
                {report.pendingExcludedCount === 1 ? "is" : "are"} excluded from
                the completed work report.
              </p>
            ) : null}
          </div>

          {/* Live PDF Preview Section */}
          <div className="flex-1 overflow-y-auto bg-slate-100/90 p-4 sm:p-6">
            <div className="flex items-center justify-between mb-2.5 px-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <Eye className="h-3.5 w-3.5" />
                Live PDF Preview
              </span>
              {loadingRemote ? (
                <span className="text-[11px] text-slate-500">
                  Loading tasks for this period...
                </span>
              ) : remoteError ? (
                <span className="text-[11px] text-rose-600">{remoteError}</span>
              ) : (
              <span className="text-[11px] text-slate-500">
                {report.completedTasks.length} completed task
                {report.completedTasks.length === 1 ? "" : "s"} •{" "}
                {report.designerGroups.length} team member
                {report.designerGroups.length === 1 ? "" : "s"}
              </span>
              )}
            </div>

            {/* Simulated A4 Paper Sheet */}
            <div className="mx-auto bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-8 text-slate-900">
              <div className="text-center pb-3 border-b border-slate-200">
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  {report.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {report.formattedDate}
                </p>
                {report.designerName ? (
                  <p className="text-xs sm:text-sm font-semibold text-slate-700 mt-1">
                    Team Member: {report.designerName}
                  </p>
                ) : null}
              </div>

              <div className="mt-3 mb-4 space-y-1">
                <p className="text-[11px] sm:text-xs font-semibold text-slate-700">
                  Completed Tasks: {report.completedTasks.length}
                  <span className="mx-2 text-slate-300">•</span>
                  Items Delivered: {report.totalItems}
                  {report.designerName ? null : (
                    <>
                      <span className="mx-2 text-slate-300">•</span>
                      Team Members: {report.designerGroups.length}
                    </>
                  )}
                </p>
                <p className="text-[10px] sm:text-[11px] text-slate-500">
                  {report.countsByPriority
                    .map(({ priority, count }) => `${priority}: ${count}`)
                    .join("   |   ")}
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-indigo-600 text-white text-[11px] font-semibold">
                      <th className="py-2 px-2.5 w-10 text-center border-r border-indigo-500/40">
                        #
                      </th>
                      <th className="py-2 px-3 w-40 border-r border-indigo-500/40">
                        Team Member
                      </th>
                      {report.isRange ? (
                        <th className="py-2 px-3 w-24 text-center border-r border-indigo-500/40">
                          Date
                        </th>
                      ) : null}
                      <th className="py-2 px-3 border-r border-indigo-500/40">
                        Completed Task
                      </th>
                      <th className="py-2 px-3 w-24 text-center">Category</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.designerGroups.length === 0 ? (
                      <tr>
                        <td className="py-4 px-2.5 text-center text-slate-400 border-t border-slate-200">
                          —
                        </td>
                        <td className="py-4 px-3 text-slate-400 border-t border-l border-slate-200">
                          —
                        </td>
                        {report.isRange ? (
                          <td className="py-4 px-3 text-center text-slate-400 border-t border-l border-slate-200">
                            —
                          </td>
                        ) : null}
                        <td className="py-4 px-3 text-slate-500 border-t border-l border-slate-200">
                          No completed tasks recorded for{" "}
                          {report.isRange ? "this period" : "this date"}.
                        </td>
                        <td className="py-4 px-3 text-center text-slate-400 border-t border-l border-slate-200">
                          —
                        </td>
                      </tr>
                    ) : (
                      report.designerGroups.map((group, groupIndex) => {
                        const rowBg =
                          groupIndex % 2 === 0 ? "bg-white" : "bg-slate-50";

                        return group.tasks.map((task, taskIdx) => (
                          <tr key={task.id} className={rowBg}>
                            {taskIdx === 0 ? (
                              <>
                                <td
                                  rowSpan={group.tasks.length}
                                  className="py-2.5 px-2.5 text-center font-medium text-slate-600 align-middle border-t border-slate-200"
                                >
                                  {groupIndex + 1}
                                </td>
                                <td
                                  rowSpan={group.tasks.length}
                                  className="py-2.5 px-3 font-semibold text-slate-900 align-middle border-t border-l border-slate-200"
                                >
                                  {group.designerName}
                                </td>
                              </>
                            ) : null}

                            {report.isRange ? (
                              <td className="py-2.5 px-3 text-center text-slate-600 whitespace-nowrap border-t border-l border-slate-200">
                                {formatTaskRowDate(task, report)}
                              </td>
                            ) : null}
                            <td className="py-2.5 px-3 text-slate-800 border-t border-l border-slate-200 leading-snug">
                              {(() => {
                                const { heading, detail, note } = formatReportTask(task);
                                const hasMore = Boolean(detail || note);
                                return (
                                  <>
                                    <span className={hasMore ? "block font-semibold text-slate-900" : undefined}>
                                      {heading}
                                    </span>
                                    {detail ? (
                                      <span className="block mt-0.5 text-slate-600">
                                        {detail}
                                      </span>
                                    ) : null}
                                    {note ? (
                                      <span className="block mt-0.5 text-slate-500">
                                        {note}
                                      </span>
                                    ) : null}
                                  </>
                                );
                              })()}
                            </td>
                            <td
                              className={`py-2.5 px-2.5 text-center font-semibold border-t border-l border-slate-200 ${
                                PREVIEW_CATEGORY_CELL[task.priority]
                              }`}
                            >
                              {task.priority}
                            </td>
                          </tr>
                        ));
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          </div>

          <SendToPortal
            date={startDate}
            taskCount={report.completedTasks.length}
            // The portal records daily team reports, so only a whole day for the whole team is sent.
            blockedReason={
              !datesValid
                ? null
                : report.isRange
                  ? "To send a copy to the Team Portal, choose a single day."
                  : designerId
                    ? "To send a copy to the Team Portal, choose all team members."
                    : report.completedTasks.length === 0
                      ? "There are no completed tasks to send to the Team Portal for this day."
                      : null
            }
            disabled={!datesValid || exporting}
            getPdfBase64={async () => {
              const { createDailyWorkReportPdfBase64 } = await import(
                "@/lib/pdf/daily-work-report"
              );
              return createDailyWorkReportPdfBase64({ options, tasks });
            }}
            onBusyChange={setSending}
          />

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-3 sm:py-4 border-t border-slate-200 bg-white shrink-0">
            <button
              type="button"
              disabled={openingTab || exporting || !datesValid}
              onClick={handleOpenPdfTab}
              className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-2 sm:px-3.5 py-2.5 sm:py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer max-sm:flex-1"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{openingTab ? "Opening..." : "Open Raw PDF"}</span>
            </button>

            <div className="flex items-center gap-2.5 sm:ml-auto max-sm:flex-1">
              <button
                type="button"
                disabled={exporting || sending}
                onClick={onClose}
                className="max-sm:hidden rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={exporting || !datesValid}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-indigo-600 px-2 sm:px-4 py-2.5 sm:py-2 max-sm:flex-1 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
              >
                <FileDown className="h-4 w-4" />
                <span>{exporting ? "Generating PDF..." : "Download PDF"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
