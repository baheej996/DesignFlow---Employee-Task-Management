"use client";

import { useState } from "react";
import { Inbox, UserCheck } from "lucide-react";
import {
  ItemCountBadge,
  PriorityBadge,
  WorkSourceBadge,
} from "./ui/Badges";
import {
  getItemCount,
  getWorkSource,
  type Designer,
  type TaskItem,
} from "@/lib/types";

interface UnassignedTasksPanelProps {
  tasks: TaskItem[];
  designers: Designer[];
  busyTaskIds: Record<string, boolean>;
  onAssign: (task: TaskItem, designerId: string) => void;
  onOpenTask: (task: TaskItem) => void;
  formatDate: (date: string) => string;
}

/** Lists tasks with no designer, with a quick way to assign each one. */
export function UnassignedTasksPanel({
  tasks,
  designers,
  busyTaskIds,
  onAssign,
  onOpenTask,
  formatDate,
}: UnassignedTasksPanelProps) {
  const activeDesigners = designers.filter((d) => d.is_active);
  // Designer picked for each task before pressing Assign.
  const [picked, setPicked] = useState<Record<string, string>>({});

  return (
    <section
      aria-labelledby="unassigned-title"
      className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col xl:max-h-[calc(100vh-4rem)]"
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
        <span
          className={`inline-flex min-w-6 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
            tasks.length > 0
              ? "bg-amber-100 text-amber-800"
              : "bg-slate-100 text-slate-500"
          }`}
        >
          {tasks.length}
        </span>
      </div>

      {tasks.length === 0 ? (
        <div className="px-4 py-8 text-center">
          <p className="text-sm font-medium text-slate-700">All caught up</p>
          <p className="text-xs text-slate-500 mt-1">
            Tasks added without a designer will appear here.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-y-auto">
          {tasks.map((task) => {
            const isBusy = Boolean(busyTaskIds[task.id]);
            const selected = picked[task.id] ?? "";
            return (
              <li key={task.id} className="px-4 py-3 space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenTask(task)}
                  title="Edit task"
                  className="block w-full text-left text-sm leading-snug text-slate-800 break-words hover:text-indigo-700 hover:underline underline-offset-2 cursor-pointer"
                >
                  {task.description}
                </button>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-slate-500">
                    {formatDate(task.assigned_date)}
                  </span>
                  <PriorityBadge priority={task.priority} />
                  <WorkSourceBadge source={getWorkSource(task)} />
                  <ItemCountBadge count={getItemCount(task)} />
                  {task.is_completed ? (
                    <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                      Completed
                    </span>
                  ) : null}
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Designer for "${task.description}"`}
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
                        ? "No active designers"
                        : "Choose designer…"}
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
