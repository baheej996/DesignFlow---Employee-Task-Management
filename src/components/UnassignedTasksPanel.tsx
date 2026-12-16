"use client";

import { TaskText } from "./ui/TaskText";
import { useState } from "react";
import { Inbox, Pencil, Plus, Trash2, UserCheck } from "lucide-react";
import {
  DueDateBadge,
  ErpStatusBadge,
  ItemCountBadge,
  PriorityBadge,
  WorkSourceBadge,
} from "./ui/Badges";
import {
  getItemCount,
  getTaskText,
  getWorkSource,
  type Designer,
  type TaskItem,
} from "@/lib/types";

interface UnassignedTasksPanelProps {
  tasks: TaskItem[];
  designers: Designer[];
  busyTaskIds: Record<string, boolean>;
  onAssign: (task: TaskItem, designerId: string) => void;
  onAddTask: () => void;
  onEditTask: (task: TaskItem) => void;
  /** Id of the task awaiting delete confirmation, shared with the task table. */
  confirmDeleteId: string | null;
  onConfirmDelete: (taskId: string | null) => void;
  onDeleteTask: (taskId: string) => void;
  formatDate: (date: string) => string;
}

/** Lists tasks with no designer: add, edit, delete, and assign each one. */
export function UnassignedTasksPanel({
  tasks,
  designers,
  busyTaskIds,
  onAssign,
  onAddTask,
  onEditTask,
  confirmDeleteId,
  onConfirmDelete,
  onDeleteTask,
  formatDate,
}: UnassignedTasksPanelProps) {
  const activeDesigners = designers.filter((d) => d.is_active);
  // Designer picked for each task before pressing Assign.
  const [picked, setPicked] = useState<Record<string, string>>({});

  return (
    <section
      aria-labelledby="unassigned-title"
      className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col min-h-0"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <Inbox className="h-4 w-4 text-slate-500 shrink-0" />
          <h2
            id="unassigned-title"
            className="text-sm font-semibold text-slate-900 truncate"
          >
            Unassigned Tasks
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex min-w-6 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
              tasks.length > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {tasks.length}
          </span>
          <button
            type="button"
            onClick={onAddTask}
            title="Add unassigned tasks"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      </div>

      {tasks.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">All caught up</p>
          <p className="text-xs text-slate-500 mt-1">
            Tasks added without a team member will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-y-auto">
          {tasks.map((task) => {
            const isBusy = Boolean(busyTaskIds[task.id]);
            const selected = picked[task.id] ?? "";
            return (
              <li key={task.id} className="px-4 py-3 space-y-2">
                <div className="flex items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => onEditTask(task)}
                    title="Edit task"
                    className="min-w-0 flex-1 text-left text-sm leading-snug text-slate-800 break-words hover:text-indigo-700 hover:underline underline-offset-2 cursor-pointer"
                  >
                    <TaskText task={task} clampDescription />
                  </button>

                  {confirmDeleteId === task.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onDeleteTask(task.id)}
                        className="rounded bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => onConfirmDelete(null)}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex shrink-0 items-center -mr-1.5 -mt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onEditTask(task)}
                        title="Edit task"
                        aria-label={`Edit "${getTaskText(task)}"`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 transition-colors cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onConfirmDelete(task.id)}
                        title="Delete task"
                        aria-label={`Delete "${getTaskText(task)}"`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    {formatDate(task.assigned_date)}
                  </span>
                  <PriorityBadge priority={task.priority} />
                  <DueDateBadge task={task} />
                  <WorkSourceBadge source={getWorkSource(task)} />
                  <ItemCountBadge count={getItemCount(task)} />
                  <ErpStatusBadge task={task} />
                  {task.is_completed ? (
                    <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                      Completed
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Team Member for "${getTaskText(task)}"`}
                    value={selected}
                    disabled={isBusy || activeDesigners.length === 0}
                    onChange={(e) =>
                      setPicked((prev) => ({
                        ...prev,
                        [task.id]: e.target.value,
                      }))
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
                  >
                    <option value="">
                      {activeDesigners.length === 0
                        ? "No active team members"
                        : "Choose team member…"}
                    </option>
                    {activeDesigners.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={isBusy || !selected}
                    onClick={() => onAssign(task, selected)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    {isBusy ? "Assigning…" : "Assign"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
