"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Filter, RotateCcw } from "lucide-react";
import { DesignerAvatar, PriorityBadge } from "./ui/Badges";
import {
  TASK_PRIORITIES,
  type Designer,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

interface CategoryAnalyticsProps {
  initialTasks: TaskItem[];
  initialDesigners: Designer[];
}

function getTodayDateString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDaysAgoDateString(days: number) {
  const now = new Date();
  now.setDate(now.getDate() - days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CategoryAnalytics({
  initialTasks,
  initialDesigners,
}: CategoryAnalyticsProps) {
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");

  // Tasks filtered by date range (used for the Designer x Category matrix)
  const dateFilteredTasks = useMemo(() => {
    return initialTasks.filter((task) => {
      if (fromDate && task.assigned_date < fromDate) return false;
      if (toDate && task.assigned_date > toDate) return false;
      return true;
    });
  }, [initialTasks, fromDate, toDate]);

  // Designer -> Completed counts per category + total completed + pending
  const designerMatrix = useMemo(() => {
    const map = new Map<
      string,
      {
        designerId: string;
        name: string;
        role: string;
        colorToken: Designer["color_token"];
        counts: Record<TaskPriority, number>;
        totalCompleted: number;
        totalPending: number;
      }
    >();

    for (const d of initialDesigners) {
      map.set(d.id, {
        designerId: d.id,
        name: d.name,
        role: d.role,
        colorToken: d.color_token,
        counts: { Major: 0, Complex: 0, Standard: 0, Routine: 0 },
        totalCompleted: 0,
        totalPending: 0,
      });
    }

    for (const task of dateFilteredTasks) {
      if (!task.designer_id) continue; // unassigned tasks have no designer row
      let row = map.get(task.designer_id);
      if (!row) {
        row = {
          designerId: task.designer_id,
          name: task.designer?.name ?? "Unknown Member",
          role: task.designer?.role ?? "Team Member",
          colorToken: task.designer?.color_token ?? "indigo",
          counts: { Major: 0, Complex: 0, Standard: 0, Routine: 0 },
          totalCompleted: 0,
          totalPending: 0,
        };
        map.set(task.designer_id, row);
      }

      if (task.is_completed) {
        row.counts[task.priority] += 1;
        row.totalCompleted += 1;
      } else {
        row.totalPending += 1;
      }
    }

    return Array.from(map.values()).sort(
      (a, b) =>
        b.totalCompleted - a.totalCompleted || a.name.localeCompare(b.name)
    );
  }, [initialDesigners, dateFilteredTasks]);

  const matrixTotals = useMemo(() => {
    const totals: Record<TaskPriority, number> = {
      Major: 0,
      Complex: 0,
      Standard: 0,
      Routine: 0,
    };
    let completed = 0;
    let pending = 0;

    for (const row of designerMatrix) {
      for (const p of TASK_PRIORITIES) {
        totals[p] += row.counts[p];
      }
      completed += row.totalCompleted;
      pending += row.totalPending;
    }

    return { totals, completed, pending };
  }, [designerMatrix]);

  function applyQuickDate(preset: "all" | "today" | "7d" | "30d") {
    const today = getTodayDateString();
    if (preset === "all") {
      setFromDate("");
      setToDate("");
    } else if (preset === "today") {
      setFromDate(today);
      setToDate(today);
    } else if (preset === "7d") {
      setFromDate(getDaysAgoDateString(6));
      setToDate(today);
    } else {
      setFromDate(getDaysAgoDateString(29));
      setToDate(today);
    }
  }

  function resetAllFilters() {
    setFromDate("");
    setToDate("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Category &amp; Team Reports
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track completed tasks per team member across categories.
          </p>
        </div>

        {(fromDate || toDate) && (
          <button
            type="button"
            onClick={resetAllFilters}
            className="inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            <span>Filter by Date Range</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["all", "All Dates"],
                ["today", "Today"],
                ["7d", "Last 7 Days"],
                ["30d", "Last 30 Days"],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyQuickDate(preset)}
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 sm:py-1 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:max-w-xl">
          <div>
            <label
              htmlFor="analytics-from"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              From Date
            </label>
            <input
              id="analytics-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="analytics-to"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              To Date
            </label>
            <input
              id="analytics-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

        </div>
      </section>

      {/* Section 1: Completed Tasks per Designer by Category */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Completed Tasks by Team Member &amp; Category
              </h2>
              <p className="text-xs text-slate-500">
                Completed tasks per category for the selected date range.
              </p>
            </div>
          </div>

          <span className="text-xs font-medium text-slate-600">
            Total Completed:{" "}
            <strong className="text-emerald-700">
              {matrixTotals.completed}
            </strong>
          </span>
        </div>

        {/* Phones: one card per person, so no column is off-screen. */}
        <ul className="md:hidden divide-y divide-slate-100">
          <li className="bg-slate-50/90 px-4 py-3">
            <CountsCard
              title={`Team Total (${designerMatrix.length})`}
              counts={matrixTotals.totals}
              completed={matrixTotals.completed}
              pending={matrixTotals.pending}
            />
          </li>
          {designerMatrix.map((row) => (
            <li key={row.designerId} className="px-4 py-3">
              <CountsCard
                avatar={<DesignerAvatar name={row.name} color={row.colorToken} />}
                title={row.name}
                subtitle={row.role}
                counts={row.counts}
                completed={row.totalCompleted}
                pending={row.totalPending}
              />
            </li>
          ))}
        </ul>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-5 pr-3">Team Member</th>
                {TASK_PRIORITIES.map((p) => (
                  <th key={p} className="py-3 px-3 text-center">
                    <PriorityBadge priority={p} />
                  </th>
                ))}
                <th className="py-3 px-3 text-center">Completed</th>
                <th className="py-3 pl-3 pr-5 text-center">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {designerMatrix.map((row) => {
                return (
                  <tr
                    key={row.designerId}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="py-3 pl-5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <DesignerAvatar
                          name={row.name}
                          color={row.colorToken}
                        />
                        <div>
                          <p className="text-xs sm:text-sm font-medium text-slate-900">
                            {row.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {row.role}
                          </p>
                        </div>
                      </div>
                    </td>

                    {TASK_PRIORITIES.map((p) => {
                      const count = row.counts[p];
                      return (
                        <td key={p} className="py-3 px-3 text-center">
                          <span
                            className={`inline-flex min-w-[34px] items-center justify-center rounded-lg px-2 py-1 text-xs font-semibold ${
                              count > 0
                                ? "bg-slate-100 text-slate-900"
                                : "text-slate-400"
                            }`}
                          >
                            {count}
                          </span>
                        </td>
                      );
                    })}

                    <td className="py-3 px-3 text-center">
                      <span className="inline-flex min-w-[34px] items-center justify-center rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                        {row.totalCompleted}
                      </span>
                    </td>

                    <td className="py-3 pl-3 pr-5 text-center">
                      <span
                        className={`inline-flex min-w-[34px] items-center justify-center rounded-lg px-2 py-0.5 text-xs font-medium ${
                          row.totalPending > 0
                            ? "bg-amber-50 border border-amber-200 text-amber-700"
                            : "text-slate-400"
                        }`}
                      >
                        {row.totalPending}
                      </span>
                    </td>
                  </tr>
                );
              })}

              {/* Totals Row */}
              <tr className="border-t-2 border-slate-200 bg-slate-50/90 font-semibold text-xs">
                <td className="py-3 pl-5 pr-3 text-slate-700">
                  Team Total ({designerMatrix.length} team members)
                </td>
                {TASK_PRIORITIES.map((p) => (
                  <td key={p} className="py-3 px-3 text-center text-slate-900">
                    {matrixTotals.totals[p]}
                  </td>
                ))}
                <td className="py-3 px-3 text-center text-emerald-700">
                  {matrixTotals.completed}
                </td>
                <td className="py-3 pl-3 pr-5 text-center text-amber-700">
                  {matrixTotals.pending}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function CountsCard({
  avatar,
  title,
  subtitle,
  counts,
  completed,
  pending,
}: {
  avatar?: React.ReactNode;
  title: string;
  subtitle?: string;
  counts: Record<TaskPriority, number>;
  completed: number;
  pending: number;
}) {
  return (
    <>
      <div className="flex items-center gap-2.5">
        {avatar}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{title}</p>
          {subtitle ? <p className="truncate text-[11px] text-slate-500">{subtitle}</p> : null}
        </div>
        <p className="shrink-0 text-right text-xs">
          <span className="block font-semibold text-emerald-700">{completed} completed</span>
          <span className={pending > 0 ? "text-amber-700" : "text-slate-500"}>
            {pending} pending
          </span>
        </p>
      </div>
      <dl className="mt-2.5 grid grid-cols-4 gap-1.5 text-center">
        {TASK_PRIORITIES.map((p) => (
          <div key={p} className="flex flex-col rounded-lg border border-slate-200 bg-white py-1.5">
            <dt className="text-[11px] text-slate-500">{p}</dt>
            <dd
              className={`text-sm font-semibold ${
                counts[p] > 0 ? "text-slate-900" : "text-slate-400"
              }`}
            >
              {counts[p]}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
