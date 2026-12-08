"use client";

import { useEffect, useMemo, useState } from "react";
import { Calendar, Eye, FileDown, ExternalLink, X } from "lucide-react";
import { PriorityBadge } from "./ui/Badges";
import {
  formatTaskDescriptionWithCount,
  prepareDailyWorkReportData,
} from "@/lib/pdf/daily-work-report";
import type { TaskItem, TaskPriority } from "@/lib/types";

interface ExportDailyReportModalProps {
  tasks: TaskItem[];
  onClose: () => void;
  onExported: (info: {
    selectedDate: string;
    exportedCount: number;
    filename: string;
  }) => void;
  onError: (message: string) => void;
}

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const PREVIEW_CATEGORY_CELL: Record<TaskPriority, string> = {
  Major: "bg-rose-100 text-rose-800",
  Complex: "bg-amber-100 text-amber-800",
  Standard: "bg-sky-100 text-sky-800",
  Routine: "bg-slate-100 text-slate-700",
};

export function ExportDailyReportModal({
  tasks,
  onClose,
  onExported,
  onError,
}: ExportDailyReportModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString);
  const [exporting, setExporting] = useState(false);
  const [openingTab, setOpeningTab] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !exporting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, exporting]);

  const report = useMemo(
    () => prepareDailyWorkReportData(selectedDate, tasks),
    [tasks, selectedDate]
  );

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDate) {
      onError("Please select a date to export.");
      return;
    }

    setExporting(true);
    try {
      const { generateDailyWorkReportPdf } = await import(
        "@/lib/pdf/daily-work-report"
      );
      const result = await generateDailyWorkReportPdf({
        selectedDate,
        tasks,
      });

      onExported({
        selectedDate,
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
    if (!selectedDate) return;
    setOpeningTab(true);
    try {
      const { createDailyWorkReportPdfBlobUrl } = await import(
        "@/lib/pdf/daily-work-report"
      );
      const { blobUrl } = await createDailyWorkReportPdfBlobUrl({
        selectedDate,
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
        if (!exporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-pdf-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 shrink-0">
          <div>
            <h2
              id="export-pdf-title"
              className="text-base font-semibold text-slate-900"
            >
              Export Daily Work Report (PDF)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select a date to preview the{" "}
              <span className="font-medium text-slate-700">
                DAILY WORK REPORT
              </span>{" "}
              before downloading.
            </p>
          </div>
          <button
            type="button"
            disabled={exporting}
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
          {/* Controls & Summary */}
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50/60 space-y-3 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="sm:w-64">
                <label
                  htmlFor="export-report-date"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Select Report Date
                </label>
                <div className="relative">
                  <Calendar className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="export-report-date"
                    type="date"
                    required
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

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
                {report.pendingExcludedCount === 1 ? "" : "s"} on this date{" "}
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
              <span className="text-[11px] text-slate-500">
                {report.completedTasks.length} completed task
                {report.completedTasks.length === 1 ? "" : "s"} •{" "}
                {report.designerGroups.length} designer
                {report.designerGroups.length === 1 ? "" : "s"}
              </span>
            </div>

            {/* Simulated A4 Paper Sheet */}
            <div className="mx-auto bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-8 text-slate-900">
              <div className="text-center pb-3 border-b border-slate-200">
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
                  DAILY WORK REPORT
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {report.formattedDate}
                </p>
              </div>

              <div className="mt-3 mb-4 space-y-1">
                <p className="text-[11px] sm:text-xs font-semibold text-slate-700">
                  Completed Tasks: {report.completedTasks.length}
                  <span className="mx-2 text-slate-300">•</span>
                  Items Delivered: {report.totalItems}
                  <span className="mx-2 text-slate-300">•</span>
                  Designers: {report.designerGroups.length}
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
                        Designer
                      </th>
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
                        <td className="py-4 px-3 text-slate-500 border-t border-l border-slate-200">
                          No completed tasks recorded for this date.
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

                            <td className="py-2.5 px-3 text-slate-800 border-t border-l border-slate-200 leading-snug">
                              {formatTaskDescriptionWithCount(task)}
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

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 sm:px-6 py-4 border-t border-slate-200 bg-white shrink-0">
            <button
              type="button"
              disabled={openingTab || exporting}
              onClick={handleOpenPdfTab}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{openingTab ? "Opening..." : "Open Raw PDF"}</span>
            </button>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={exporting}
                onClick={onClose}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={exporting}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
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
