"use client";

import { useMemo, useState } from "react";
import { Calendar, CheckCircle2, Filter, Layers, RotateCcw } from "lucide-react";
import { DesignerAvatar, ItemCountBadge, PriorityBadge } from "./ui/Badges";
import {
  TASK_PRIORITIES,
  getItemCount,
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

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function CategoryAnalytics({
  initialTasks,
  initialDesigners,
}: CategoryAnalyticsProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    "all" | TaskPriority
  >("all");
  const [selectedDesignerId, setSelectedDesignerId] = useState<string>("all");
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [statusScope, setStatusScope] = useState<"completed" | "all">(
    "completed"
  );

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
          name: task.designer?.name ?? "Unknown Designer",
          role: task.designer?.role ?? "Designer",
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

  // Date-by-date breakdown based on selected category, designer, and status scope
  const dateBreakdown = useMemo(() => {
    const matchingTasks = dateFilteredTasks.filter((task) => {
      if (selectedCategory !== "all" && task.priority !== selectedCategory) {
        return false;
      }
      if (
        selectedDesignerId !== "all" &&
        task.designer_id !== selectedDesignerId
      ) {
        return false;
      }
      if (statusScope === "completed" && !task.is_completed) {
        return false;
      }
      return true;
    });

    const grouped = new Map<
      string,
      {
        date: string;
        completedCount: number;
        pendingCount: number;
        tasks: TaskItem[];
        designers: Set<string>;
        countsByCategory: Record<TaskPriority, number>;
      }
    >();

    for (const task of matchingTasks) {
      let bucket = grouped.get(task.assigned_date);
      if (!bucket) {
        bucket = {
          date: task.assigned_date,
          completedCount: 0,
          pendingCount: 0,
          tasks: [],
          designers: new Set<string>(),
          countsByCategory: { Major: 0, Complex: 0, Standard: 0, Routine: 0 },
        };
        grouped.set(task.assigned_date, bucket);
      }

      bucket.tasks.push(task);
      bucket.designers.add(
        task.designer?.name ?? (task.designer_id ? "Unknown Designer" : "Unassigned")
      );
      bucket.countsByCategory[task.priority] += 1;
      if (task.is_completed) bucket.completedCount += 1;
      else bucket.pendingCount += 1;
    }

    return Array.from(grouped.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );
  }, [dateFilteredTasks, selectedCategory, selectedDesignerId, statusScope]);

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
    setSelectedCategory("all");
    setSelectedDesignerId("all");
    setFromDate("");
    setToDate("");
    setStatusScope("completed");
  }

  const activeDesignerName =
    selectedDesignerId === "all"
      ? null
      : designerMatrix.find((d) => d.designerId === selectedDesignerId)?.name ??
        "Selected Designer";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Category &amp; Designer Reports
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track completed tasks per designer across categories and inspect
            task dates by category.
          </p>
        </div>

        {(selectedCategory !== "all" ||
          selectedDesignerId !== "all" ||
          fromDate ||
          toDate ||
          statusScope !== "completed") && (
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
            <span>Filter by Date Range, Category &amp; Designer</span>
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
                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700 transition-colors cursor-pointer"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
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
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="analytics-category"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Task Category
            </label>
            <select
              id="analytics-category"
              value={selectedCategory}
              onChange={(e) =>
                setSelectedCategory(e.target.value as "all" | TaskPriority)
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="analytics-designer"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Designer
            </label>
            <select
              id="analytics-designer"
              value={selectedDesignerId}
              onChange={(e) => setSelectedDesignerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Designers</option>
              {designerMatrix.map((d) => (
                <option key={d.designerId} value={d.designerId}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="analytics-status"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Date View Scope
            </label>
            <select
              id="analytics-status"
              value={statusScope}
              onChange={(e) =>
                setStatusScope(e.target.value as "completed" | "all")
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs sm:text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
            >
              <option value="completed">Completed Tasks Only</option>
              <option value="all">Completed + Pending</option>
            </select>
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
                Completed Tasks by Designer &amp; Category
              </h2>
              <p className="text-xs text-slate-500">
                Click any designer or category count below to view the exact
                dates underneath.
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

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 pl-5 pr-3">Designer</th>
                {TASK_PRIORITIES.map((p) => (
                  <th key={p} className="py-3 px-3 text-center">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCategory(
                          selectedCategory === p ? "all" : p
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition-colors cursor-pointer ${
                        selectedCategory === p
                          ? "ring-2 ring-indigo-500 ring-offset-1"
                          : "hover:opacity-80"
                      }`}
                    >
                      <PriorityBadge priority={p} />
                    </button>
                  </th>
                ))}
                <th className="py-3 px-3 text-center">Completed</th>
                <th className="py-3 pl-3 pr-5 text-center">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {designerMatrix.map((row) => {
                const isSelectedDesigner =
                  selectedDesignerId === row.designerId;
                return (
                  <tr
                    key={row.designerId}
                    className={`transition-colors ${
                      isSelectedDesigner
                        ? "bg-indigo-50/50"
                        : "hover:bg-slate-50/70"
                    }`}
                  >
                    <td className="py-3 pl-5 pr-3">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDesignerId(
                            isSelectedDesigner ? "all" : row.designerId
                          )
                        }
                        className="flex items-center gap-2.5 text-left group cursor-pointer"
                      >
                        <DesignerAvatar
                          name={row.name}
                          color={row.colorToken}
                        />
                        <div>
                          <p className="text-xs sm:text-sm font-medium text-slate-900 group-hover:text-indigo-600">
                            {row.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {row.role}
                          </p>
                        </div>
                      </button>
                    </td>

                    {TASK_PRIORITIES.map((p) => {
                      const count = row.counts[p];
                      const isCellActive =
                        selectedDesignerId === row.designerId &&
                        selectedCategory === p;

                      return (
                        <td key={p} className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDesignerId(row.designerId);
                              setSelectedCategory(p);
                            }}
                            className={`inline-flex min-w-[34px] items-center justify-center rounded-lg px-2 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                              isCellActive
                                ? "bg-indigo-600 text-white"
                                : count > 0
                                ? "bg-slate-100 text-slate-900 hover:bg-indigo-50 hover:text-indigo-700"
                                : "text-slate-400 hover:bg-slate-50"
                            }`}
                          >
                            {count}
                          </button>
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
                  Team Total ({designerMatrix.length} designers)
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

      {/* Section 2: Dates Based on Task Category */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4.5 w-4.5 text-indigo-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Dates by Task Category
              </h2>
              <p className="text-xs text-slate-500">
                Showing{" "}
                <strong className="text-slate-700">
                  {selectedCategory === "all"
                    ? "All Categories"
                    : `${selectedCategory} Category`}
                </strong>
                {activeDesignerName ? (
                  <>
                    {" "}
                    for{" "}
                    <strong className="text-slate-700">
                      {activeDesignerName}
                    </strong>
                  </>
                ) : null}{" "}
                ({statusScope === "completed" ? "completed tasks" : "all tasks"}
                ).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                selectedCategory === "all"
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              All
            </button>
            {TASK_PRIORITIES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setSelectedCategory(p)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                  selectedCategory === p
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {dateBreakdown.length === 0 ? (
          <div className="py-12 px-6 text-center">
            <div className="mx-auto h-11 w-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <Layers className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              No matching dates found
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Try switching category, designer, or widening the date range.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {dateBreakdown.map((group) => (
              <div key={group.date} className="p-4 sm:px-6 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-xs font-semibold text-indigo-800">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDate(group.date)}
                    </span>
                    <span className="text-xs text-slate-500">
                      {group.designers.size} designer
                      {group.designers.size === 1 ? "" : "s"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {TASK_PRIORITIES.filter(
                      (p) => group.countsByCategory[p] > 0
                    ).map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 pr-2 py-0.5 pl-0.5 text-[11px] font-medium text-slate-700"
                      >
                        <PriorityBadge priority={p} />
                        <span>{group.countsByCategory[p]}</span>
                      </span>
                    ))}

                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                      {group.completedCount} completed
                    </span>
                    {group.pendingCount > 0 ? (
                      <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                        {group.pendingCount} pending
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {group.tasks.map((task) => (
                    <div
                      key={task.id}
                      className={`rounded-xl border px-3.5 py-2.5 flex items-start justify-between gap-3 ${
                        task.is_completed
                          ? "border-emerald-200/80 bg-emerald-50/30"
                          : "border-slate-200 bg-white"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm text-slate-800 leading-snug">
                          {task.description}
                          {getItemCount(task) > 1 ? (
                            <span className="ml-1.5 align-middle">
                              <ItemCountBadge count={getItemCount(task)} />
                            </span>
                          ) : null}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-medium text-slate-700">
                            {task.designer?.name ??
                              (task.designer_id ? "Unknown Designer" : "Unassigned")}
                          </span>
                          <span>•</span>
                          <span
                            className={
                              task.is_completed
                                ? "text-emerald-700 font-medium"
                                : "text-amber-700 font-medium"
                            }
                          >
                            {task.is_completed ? "Completed" : "Pending"}
                          </span>
                        </div>
                      </div>
                      <PriorityBadge priority={task.priority} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
