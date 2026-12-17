"use client";

import { TaskText } from "./ui/TaskText";
import { useId, useMemo, useState } from "react";
import { AlarmClock } from "lucide-react";
import { DesignerAvatar, PriorityBadge } from "./ui/Badges";
import { DueDateBadge, useNow } from "./ui/DueDateBadge";
import { getDueDeadline, getTaskText, type TaskItem } from "@/lib/types";

/** Tasks due within this window (or already overdue) are listed. */
const WINDOW_MS = 24 * 60 * 60 * 1000;
/** Tasks a compact panel shows before "Show all". */
const COMPACT_LIMIT = 3;

interface DueSoonPanelProps {
  tasks: TaskItem[];
  busyTaskIds: Record<string, boolean>;
  onToggleComplete: (task: TaskItem) => void;
  onOpenTask: (task: TaskItem) => void;
  /** Phone layout: hidden when nothing is due, and only the most urgent tasks until expanded. */
  compact?: boolean;
  className?: string;
}

/** Open tasks that are overdue or due in the next 24 hours, most urgent first. */
export function DueSoonPanel({
  tasks,
  busyTaskIds,
  onToggleComplete,
  onOpenTask,
  compact = false,
  className = "",
}: DueSoonPanelProps) {
  const nowMs = useNow();
  const titleId = useId();
  const [showAll, setShowAll] = useState(false);

  // Deadlines only change when tasks do; the clock just moves the cut-off.
  const withDeadlines = useMemo(
    () =>
      tasks
        .filter((t) => !t.is_completed)
        .map((task) => ({ task, deadline: getDueDeadline(task)?.getTime() ?? null }))
        .filter((t): t is { task: TaskItem; deadline: number } => t.deadline !== null)
        .sort((a, b) => a.deadline - b.deadline),
    [tasks]
  );

  const dueSoon =
    nowMs === null ? [] : withDeadlines.filter((t) => t.deadline - nowMs <= WINDOW_MS);
  const overdueCount =
    nowMs === null ? 0 : dueSoon.filter((t) => t.deadline < nowMs).length;
  const shown = compact && !showAll ? dueSoon.slice(0, COMPACT_LIMIT) : dueSoon;
  const hiddenCount = dueSoon.length - shown.length;

  if (compact && dueSoon.length === 0) return null;

  return (
    <section
      aria-labelledby={titleId}
      className={`bg-white border rounded-2xl shadow-xs overflow-hidden flex flex-col min-h-0 ${
        compact && overdueCount > 0 ? "border-rose-200" : "border-slate-200"
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <AlarmClock className="h-4 w-4 text-slate-500 shrink-0" />
          <h2
            id={titleId}
            className="text-sm font-semibold text-slate-900 truncate"
          >
            Due Soon
          </h2>
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            next 24h
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {overdueCount > 0 ? (
            <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
              {overdueCount} overdue
            </span>
          ) : null}
          <span
            className={`inline-flex min-w-6 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
              dueSoon.length > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {dueSoon.length}
          </span>
        </div>
      </div>

      {dueSoon.length === 0 ? (
        <div className="px-4 py-6 text-center">
          <p className="text-sm font-medium text-slate-700">No deadlines close</p>
          <p className="text-xs text-slate-500 mt-1">
            Open tasks due in the next 24 hours will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-y-auto">
          {shown.map(({ task }) => {
            const isBusy = Boolean(busyTaskIds[task.id]);
            const designerName = task.designer?.name ?? "Unassigned";
            if (compact) {
              return (
                <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={isBusy}
                    onChange={() => onToggleComplete(task)}
                    title="Mark as completed"
                    aria-label={`Mark "${getTaskText(task)}" as completed`}
                    className="h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => onOpenTask(task)}
                    title="Open task details"
                    className="min-w-0 flex-1 space-y-1 text-left cursor-pointer"
                  >
                    <span className="block truncate text-sm font-semibold text-slate-900">
                      {task.title?.trim() || getTaskText(task)}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                      <DueDateBadge task={task} />
                      <span
                        className={`min-w-0 break-words text-[11px] ${
                          task.designer ? "text-slate-600" : "italic text-slate-400"
                        }`}
                      >
                        {designerName}
                      </span>
                    </span>
                  </button>
                </li>
              );
            }
            return (
              <li key={task.id} className="px-4 py-3 space-y-2">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={isBusy}
                    onChange={() => onToggleComplete(task)}
                    title="Mark as completed"
                    aria-label={`Mark "${getTaskText(task)}" as completed`}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => onOpenTask(task)}
                    title="Open task details"
                    className="min-w-0 flex-1 text-left text-sm leading-snug text-slate-800 break-words hover:text-indigo-700 hover:underline underline-offset-2 cursor-pointer"
                  >
                    <TaskText task={task} clampDescription />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-6.5">
                  <DueDateBadge task={task} />
                  <PriorityBadge priority={task.priority} />
                  <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] text-slate-600">
                    {task.designer ? (
                      <DesignerAvatar
                        name={designerName}
                        color={task.designer.color_token}
                      />
                    ) : null}
                    <span
                      className={`truncate ${task.designer ? "" : "italic text-slate-400"}`}
                    >
                      {designerName}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {compact && (hiddenCount > 0 || showAll) ? (
        <button
          type="button"
          aria-expanded={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="border-t border-slate-100 px-4 py-3 text-sm font-medium text-indigo-700 hover:bg-slate-50 cursor-pointer"
        >
          {showAll ? "Show less" : `Show all ${dueSoon.length}`}
        </button>
      ) : null}
    </section>
  );
}
