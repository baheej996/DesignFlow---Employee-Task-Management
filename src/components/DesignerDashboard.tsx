"use client";

import { TaskText } from "./ui/TaskText";
import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardList,
  Search,
} from "lucide-react";
import { DesignerAvatar, DueDateBadge, ItemCountBadge } from "./ui/Badges";
import {
  getItemCount,
  type Designer,
  type ReviewEvent,
  type TaskItem,
} from "@/lib/types";

interface DesignerDashboardProps {
  designer: Designer;
  tasks: TaskItem[];
  events: ReviewEvent[];
  loadError?: string | null;
}

type StatusFilter = "all" | "pending" | "completed";
type PeriodFilter = "this-month" | "last-month" | "last-90-days" | "all";

const PERIODS: Array<{ value: PeriodFilter; label: string }> = [
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "last-90-days", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

const PAGE_SIZE_OPTIONS = [10, 20, 50] as const;

function toDateString(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function periodRange(period: PeriodFilter): { start: string; end: string } | null {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (period) {
    case "this-month":
      return { start: toDateString(new Date(y, m, 1)), end: "9999-12-31" };
    case "last-month":
      return {
        start: toDateString(new Date(y, m - 1, 1)),
        end: toDateString(new Date(y, m, 0)),
      };
    case "last-90-days":
      return {
        start: toDateString(new Date(y, m, now.getDate() - 89)),
        end: "9999-12-31",
      };
    case "all":
      return null;
  }
}

function formatLongDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatTimestamp(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function DesignerDashboard({
  designer,
  tasks,
  events,
  loadError = null,
}: DesignerDashboardProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [period, setPeriod] = useState<PeriodFilter>("this-month");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Latest manager feedback per task.
  const latestFeedbackByTask = useMemo(() => {
    const map = new Map<string, ReviewEvent>();
    for (const event of events) {
      if (!event.task_id || !event.feedback) continue;
      if (event.event_type === "submission") continue;
      const prev = map.get(event.task_id);
      if (!prev || event.occurred_at >= prev.occurred_at) {
        map.set(event.task_id, event);
      }
    }
    return map;
  }, [events]);

  const tasksInPeriod = useMemo(() => {
    const range = periodRange(period);
    if (!range) return tasks;
    return tasks.filter(
      (t) => t.assigned_date >= range.start && t.assigned_date <= range.end
    );
  }, [tasks, period]);

  const stats = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let items = 0;
    for (const t of tasksInPeriod) {
      if (t.is_completed) {
        completed += 1;
        items += getItemCount(t);
      } else {
        pending += 1;
      }
    }
    return { total: tasksInPeriod.length, pending, completed, items };
  }, [tasksInPeriod]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasksInPeriod.filter((t) => {
      if (statusFilter === "pending" && t.is_completed) return false;
      if (statusFilter === "completed" && !t.is_completed) return false;
      if (
        query &&
        !t.description.toLowerCase().includes(query) &&
        !(t.title ?? "").toLowerCase().includes(query)
      )
        return false;
      return true;
    });
  }, [tasksInPeriod, statusFilter, searchQuery]);

  const totalFiltered = filteredTasks.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const rangeStart = totalFiltered === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, totalFiltered);

  const groupedByDate = useMemo(() => {
    const pageTasks = filteredTasks.slice(
      (safePage - 1) * pageSize,
      safePage * pageSize
    );
    const groups: Array<{ date: string; tasks: TaskItem[] }> = [];
    for (const task of pageTasks) {
      const last = groups[groups.length - 1];
      if (last && last.date === task.assigned_date) {
        last.tasks.push(task);
      } else {
        groups.push({ date: task.assigned_date, tasks: [task] });
      }
    }
    return groups;
  }, [filteredTasks, safePage, pageSize]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | "ellipsis"> = [1];
    if (safePage > 3) pages.push("ellipsis");
    for (
      let p = Math.max(2, safePage - 1);
      p <= Math.min(totalPages - 1, safePage + 1);
      p += 1
    ) {
      pages.push(p);
    }
    if (safePage < totalPages - 2) pages.push("ellipsis");
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  function goToPage(page: number) {
    setCurrentPage(Math.min(Math.max(1, page), totalPages));
  }

  const statCards: Array<{
    key: StatusFilter;
    label: string;
    value: number;
    tone: string;
    active: string;
  }> = [
    {
      key: "all",
      label: "Total Tasks",
      value: stats.total,
      tone: "text-slate-900",
      active: "border-indigo-300 bg-indigo-50/40",
    },
    {
      key: "pending",
      label: "Pending",
      value: stats.pending,
      tone: "text-amber-700",
      active: "border-amber-300 bg-amber-50/50",
    },
    {
      key: "completed",
      label: "Completed",
      value: stats.completed,
      tone: "text-emerald-700",
      active: "border-emerald-300 bg-emerald-50/50",
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <DesignerAvatar name={designer.name} color={designer.color_token} />
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight truncate">
            My Tasks
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 truncate">
            {designer.name} · {designer.role}
          </p>
        </div>
      </div>

      {loadError ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>Couldn&apos;t load your tasks: {loadError}</span>
        </div>
      ) : null}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => {
              setStatusFilter(card.key);
              setCurrentPage(1);
            }}
            className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
              statusFilter === card.key
                ? card.active
                : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p className={`mt-1 text-2xl font-semibold ${card.tone}`}>
              {card.value}
            </p>
          </button>
        ))}
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Items Delivered</p>
          <p className="mt-1 text-2xl font-semibold text-indigo-700">
            {stats.items}
          </p>
        </div>
      </div>

      {/* Filters & list */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="grid grid-cols-3 sm:inline-flex rounded-lg bg-slate-100 p-1 w-full sm:w-auto">
            {(
              [
                ["all", "All"],
                ["pending", "Pending"],
                ["completed", "Completed"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setStatusFilter(value);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md text-center transition-colors cursor-pointer ${
                  statusFilter === value
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search my tasks..."
                className="w-full sm:w-52 rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <select
              aria-label="Period"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value as PeriodFilter);
                setCurrentPage(1);
              }}
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {totalFiltered === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="mx-auto h-11 w-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <ClipboardList className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              {tasks.length === 0
                ? "No tasks assigned to you yet"
                : "No tasks match these filters"}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {tasks.length === 0
                ? "Tasks your manager assigns to you will appear here."
                : "Try a different period or status."}
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100">
              {groupedByDate.map((group) => (
                <div key={group.date}>
                  <div className="px-4 sm:px-5 py-2 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    {formatLongDate(group.date)}
                  </div>
                  <ul className="divide-y divide-slate-100">
                    {group.tasks.map((task) => {
                      const feedback = latestFeedbackByTask.get(task.id);
                      return (
                        <li
                          key={task.id}
                          className={`px-4 sm:px-5 py-3 flex items-start gap-3 ${
                            task.is_completed ? "bg-emerald-50/30" : ""
                          }`}
                        >
                          {task.is_completed ? (
                            <CheckCircle2
                              className="h-4.5 w-4.5 mt-0.5 shrink-0 text-emerald-600"
                              aria-label="Completed"
                            />
                          ) : (
                            <Circle
                              className="h-4.5 w-4.5 mt-0.5 shrink-0 text-slate-300"
                              aria-label="Pending"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-sm ${
                                  task.is_completed
                                    ? "text-slate-600"
                                    : "text-slate-900 font-medium"
                                }`}
                              >
                                <TaskText task={task} />
                              </span>
                              <ItemCountBadge count={getItemCount(task)} />
                              <DueDateBadge task={task} />
                            </div>
                            {feedback?.feedback ? (
                              <p className="mt-1.5 text-xs text-slate-600 whitespace-pre-line">
                                <span className="font-medium text-slate-700">
                                  {feedback.actor_name || "Manager"}
                                </span>{" "}
                                <span className="text-slate-400">
                                  ({formatTimestamp(feedback.occurred_at)})
                                </span>
                                : {feedback.feedback}
                              </p>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50/60">
              <div className="flex items-center gap-3 text-xs text-slate-600">
                <span>
                  Showing {rangeStart}–{rangeEnd} of {totalFiltered}
                </span>
                <select
                  aria-label="Tasks per page"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} per page
                    </option>
                  ))}
                </select>
              </div>

              {totalPages > 1 ? (
                <nav
                  aria-label="Pagination"
                  className="flex items-center gap-1 self-end sm:self-auto"
                >
                  <button
                    type="button"
                    onClick={() => goToPage(safePage - 1)}
                    disabled={safePage === 1}
                    aria-label="Previous page"
                    className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  {pageNumbers.map((p, i) =>
                    p === "ellipsis" ? (
                      <span
                        key={`ellipsis-${i}`}
                        className="px-1.5 text-xs text-slate-400"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => goToPage(p)}
                        aria-current={p === safePage ? "page" : undefined}
                        className={`min-w-8 rounded-lg border px-2 py-1 text-xs font-medium cursor-pointer ${
                          p === safePage
                            ? "border-indigo-600 bg-indigo-600 text-white"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {p}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => goToPage(safePage + 1)}
                    disabled={safePage === totalPages}
                    aria-label="Next page"
                    className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </nav>
              ) : null}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
