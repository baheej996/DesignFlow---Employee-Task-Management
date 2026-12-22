"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { EditTaskModal } from "./EditTaskModal";
import {
  DesignerAvatar,
  DueDateBadge,
  ItemCountBadge,
  PriorityBadge,
  WorkSourceBadge,
} from "./ui/Badges";
import { PageHeader } from "./ui/PageHeader";
import { TaskText } from "./ui/TaskText";
import { ToastPopup, useToast } from "./ui/Toast";
import { useTaskUndo } from "./useTaskUndo";
import { formatDate } from "@/lib/format-date";
import {
  getItemCount,
  getTaskText,
  getWorkSource,
  type Designer,
  type TaskItem,
} from "@/lib/types";

type StatusFilter = "pending" | "completed" | "all";

const EMPTY_TEXT: Record<StatusFilter, string> = {
  pending: "No pending tasks",
  completed: "Nothing completed recently",
  all: "No tasks",
};

/** Open tasks first, then the soonest deadline; tasks without one come last. */
function compareTasks(a: TaskItem, b: TaskItem): number {
  return (
    Number(a.is_completed) - Number(b.is_completed) ||
    (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
    (a.due_time ?? "99").localeCompare(b.due_time ?? "99") ||
    a.assigned_date.localeCompare(b.assigned_date)
  );
}

/** Designers side by side, each with their assigned tasks listed underneath. */
export function DesignerBoard({
  initialTasks,
  designers,
  completedDays,
  loadError,
}: {
  initialTasks: TaskItem[];
  designers: Designer[];
  /** How far back completed tasks are included. */
  completedDays: number;
  loadError: string | null;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const { toast, showToast, dismissToast } = useToast();
  const undoAction = useTaskUndo({
    showToast,
    onRestored: (restored) => {
      setTasks((prev) => prev.map((t) => (t.id === restored.id ? restored : t)));
      router.refresh();
    },
  });
  const boardRef = useRef<HTMLDivElement>(null);
  /** Phones only: the column nearest the left edge. */
  const [currentColumn, setCurrentColumn] = useState(0);

  if (initialTasks !== prevInitialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }

  const columns = useMemo(
    () =>
      designers
        .map((designer) => {
          const own = tasks.filter((t) => t.designer_id === designer.id);
          return {
            designer,
            pending: own.filter((t) => !t.is_completed).length,
            visible: own
              .filter((t) => status === "all" || t.is_completed === (status === "completed"))
              .sort(compareTasks),
          };
        })
        // Archived designers only appear while they still have tasks to show.
        .filter((c) => c.designer.is_active || c.visible.length > 0),
    [designers, tasks, status]
  );

  async function handleToggle(task: TaskItem) {
    const isCompleted = !task.is_completed;
    setBusyTaskIds((prev) => ({ ...prev, [task.id]: true }));
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted }),
      });
      const data = (await response.json()) as { task?: TaskItem; error?: string };
      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to update the task.");
      }
      const updated = data.task;
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      router.refresh();
      showToast({
        tone: "success",
        title: isCompleted ? "Task Completed" : "Task Reopened",
        detail: `"${updated.title?.trim() || getTaskText(updated)}" is now ${
          isCompleted ? "completed" : "pending"
        }.`,
        action: undoAction(task, updated),
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Could Not Update Task",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setBusyTaskIds((prev) => ({ ...prev, [task.id]: false }));
    }
  }

  function trackColumn() {
    const board = boardRef.current;
    if (!board) return;
    const lefts = [...board.children].map((c) =>
      Math.abs((c as HTMLElement).offsetLeft - board.offsetLeft - board.scrollLeft)
    );
    setCurrentColumn(
      // The last columns can't reach the left edge, so the end counts as the last one.
      board.scrollLeft > 0 && board.scrollLeft + board.clientWidth >= board.scrollWidth - 2
        ? lefts.length - 1
        : lefts.indexOf(Math.min(...lefts))
    );
  }

  function showColumn(index: number) {
    const board = boardRef.current;
    const column = board?.children[index] as HTMLElement | undefined;
    if (!board || !column) return;
    board.scrollTo({ left: column.offsetLeft - board.offsetLeft, behavior: "smooth" });
    // Back to the top of the lists when already scrolled down past it (112px: header + names).
    const top = board.getBoundingClientRect().top - 112;
    if (top < 0) window.scrollBy({ top, behavior: "smooth" });
  }

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 md:flex-nowrap md:items-end">
        <PageHeader
          hideDescriptionOnPhones
          title="Team Board"
          description={`Each team member's assigned tasks, soonest deadline first.${
            status === "pending" ? "" : ` Completed tasks go back ${completedDays} days.`
          }`}
          error={loadError}
        />
        <div
          role="group"
          aria-label="Show tasks"
          className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-slate-100 p-1"
        >
          {(["pending", "completed", "all"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={status === value}
              onClick={() => setStatus(value)}
              className={`rounded-md px-2.5 sm:px-3 py-1.5 text-xs font-medium capitalize transition-colors cursor-pointer ${
                status === value
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <ToastPopup toast={toast} onDismiss={dismissToast} />

      {columns.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          No team members yet. Add them on the My Team page.
        </p>
      ) : (
        <>
        {columns.length > 1 ? (
          <nav
            aria-label="Jump to a team member"
            className="sm:hidden sticky top-14 z-20 -mx-3 mb-0 flex gap-2 overflow-x-auto bg-slate-50 px-3 py-2 [scrollbar-width:none]"
          >
            {columns.map(({ designer, pending }, index) => (
              <button
                key={designer.id}
                type="button"
                aria-current={index === currentColumn ? "true" : undefined}
                onClick={() => showColumn(index)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium cursor-pointer ${
                  index === currentColumn
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                <span className="max-w-28 truncate">{designer.name}</span>
                {pending > 0 ? <span className="font-semibold text-amber-700">{pending}</span> : null}
              </button>
            ))}
          </nav>
        ) : null}
        <div
          ref={boardRef}
          onScroll={trackColumn}
          role="region"
          aria-label="Tasks by team member"
          tabIndex={0}
          className="max-sm:!mt-2 flex snap-x gap-4 overflow-x-auto pb-3 items-start focus-visible:outline-2 focus-visible:outline-indigo-500"
        >
          {columns.map(({ designer, pending, visible }) => (
            <section
              key={designer.id}
              aria-labelledby={`board-${designer.id}`}
              className="flex w-72 shrink-0 grow snap-start flex-col rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden sm:max-h-[calc(100dvh-13rem)] min-h-40 sm:max-w-md"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3">
                <DesignerAvatar name={designer.name} color={designer.color_token} />
                <div className="min-w-0 flex-1">
                  <h2
                    id={`board-${designer.id}`}
                    title={designer.name}
                    className="truncate text-sm font-semibold text-slate-900"
                  >
                    {designer.name}
                  </h2>
                  <p className="truncate text-[11px] text-slate-500">
                    {designer.is_active ? designer.role : "Archived"}
                  </p>
                </div>
                <span
                  title={`${pending} pending task${pending === 1 ? "" : "s"}`}
                  className={`inline-flex min-w-6 shrink-0 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                    pending > 0 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"
                  }`}
                >
                  {pending}
                </span>
              </div>

              {visible.length === 0 ? (
                <p className="px-4 py-8 text-center text-xs text-slate-500">
                  {EMPTY_TEXT[status]}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 overflow-y-auto">
                  {visible.map((task) => (
                    <li key={task.id} className="flex items-start gap-2.5 px-4 py-3">
                      <input
                        type="checkbox"
                        checked={task.is_completed}
                        disabled={Boolean(busyTaskIds[task.id])}
                        onChange={() => void handleToggle(task)}
                        aria-label={`Completed: ${getTaskText(task)}`}
                        title={task.is_completed ? "Mark as pending" : "Mark as completed"}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer disabled:opacity-50"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingTask(task)}
                          title="Edit task"
                          className={`block w-full text-left text-sm leading-snug text-slate-800 break-words hover:underline underline-offset-2 cursor-pointer ${
                            task.is_completed ? "opacity-60" : ""
                          }`}
                        >
                          <TaskText task={task} clampDescription />
                        </button>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={task.priority} />
                          <DueDateBadge task={task} />
                          <WorkSourceBadge source={getWorkSource(task)} />
                          <ItemCountBadge count={getItemCount(task)} />
                          <span className="text-[11px] text-slate-500">
                            Assigned {formatDate(task.assigned_date)}
                          </span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
        </>
      )}

      {editingTask ? (
        <EditTaskModal
          task={editingTask}
          designers={designers}
          onClose={() => setEditingTask(null)}
          onSave={(updated) => {
            const action = undoAction(editingTask, updated);
            setEditingTask(null);
            setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
            router.refresh();
            showToast({
              tone: "success",
              title: "Task Updated",
              detail: updated.designer_id
                ? "Your changes were saved."
                : "Moved to Unassigned Tasks.",
              action,
            });
          }}
          onError={(msg) =>
            showToast({ tone: "error", title: "Could Not Update Task", detail: msg })
          }
        />
      ) : null}
    </div>
  );
}
