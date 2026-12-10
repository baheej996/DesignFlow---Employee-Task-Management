"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  ClipboardList,
  MessageSquareWarning,
  Search,
} from "lucide-react";
import {
  DesignerAvatar,
  ItemCountBadge,
  PriorityBadge,
  ReviewStatusBadge,
} from "./ui/Badges";
import {
  TASK_PRIORITIES,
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

type StatusFilter = "all" | "pending" | "completed" | "revision";
type PeriodFilter = "this-month" | "last-month" | "last-90-days" | "all";

const PERIODS: Array<{ value: PeriodFilter; label: string }> = [
  { value: "this-month", label: "This month" },
  { value: "last-month", label: "Last month" },
  { value: "last-90-days", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

const PAGE_SIZE = 40;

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
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Latest manager feedback per task (review decisions and reopen reasons).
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
    let approved = 0;
    for (const t of tasksInPeriod) {
      if (t.is_completed) {
        completed += 1;
        items += getItemCount(t);
      } else {
        pending += 1;
      }
      if (t.review_status === "approved") approved += 1;
    }
    return { pending, completed, items, approved };
  }, [tasksInPeriod]);

  // Revisions needing attention are shown regardless of the period filter.
  const needsRevision = useMemo(
    () => tasks.filter((t) => t.review_status === "revision_required"),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const source = statusFilter === "revision" ? needsRevision : tasksInPeriod;
    return source.filter((t) => {
      if (statusFilter === "pending" && t.is_completed) return false;
      if (statusFilter === "completed" && !t.is_completed) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (query && !t.description.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [tasksInPeriod, needsRevision, statusFilter, priorityFilter, searchQuery]);

  const visibleTasks = filteredTasks.slice(0, visibleCount);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ date: string; tasks: TaskItem[] }> = [];
    for (const task of visibleTasks) {
      const last = groups[groups.length - 1];
      if (last && last.date === task.assigned_date) {
        last.tasks.push(task);
      } else {
        groups.push({ date: task.assigned_date, tasks: [task] });
      }
    }
    return groups;
  }, [visibleTasks]);

  function resetPaging() {
    setVisibleCount(PAGE_SIZE);
  }

  const statCards: Array<{
    key: StatusFilter;
    label: string;
    value: number;
    tone: string;
    active: string;
  }> = [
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
    {
      key: "revision",
      label: "Needs Revision",
      value: needsRevision.length,
      tone: "text-rose-700",
      active: "border-rose-300 bg-rose-50/50",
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

      {/* Revision alert */}
      {needsRevision.length > 0 ? (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 sm:p-5">
          <div className="flex items-center gap-2 text-rose-800">
            <MessageSquareWarning className="h-4.5 w-4.5" />
            <h2 className="text-sm font-semibold">
              {needsRevision.length} task{needsRevision.length === 1 ? "" : "s"}{" "}
              need{needsRevision.length === 1 ? "s" : ""} revision
            </h2>
          </div>
          <ul className="mt-3 space-y-2.5">
            {needsRevision.slice(0, 5).map((task) => {
              const feedback = latestFeedbackByTask.get(task.id);
              return (
                <li
                  key={task.id}
                  className="rounded-xl border border-rose-200/70 bg-white px-3.5 py-2.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      {task.description}
                    </span>
                    <ItemCountBadge count={getItemCount(task)} />
                    <span className="text-[11px] text-slate-500">
                      {formatLongDate(task.assigned_date)}
                    </span>
                  </div>
                  {feedback?.feedback ? (
                    <p className="mt-1 text-xs text-slate-700 whitespace-pre-line">
                      <span className="font-semibold text-rose-700">
                        Feedback:
                      </span>{" "}
                      {feedback.feedback}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {needsRevision.length > 5 ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("revision");
                resetPaging();
              }}
              className="mt-2 text-xs font-medium text-rose-700 hover:underline cursor-pointer"
            >
              View all {needsRevision.length}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => {
              setStatusFilter((prev) => (prev === card.key ? "all" : card.key));
              resetPaging();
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
          <p className="text-[11px] text-slate-400 mt-0.5">
            {stats.approved} approved
          </p>
        </div>
      </div>

      {/* Filters & list */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="grid grid-cols-4 sm:inline-flex rounded-lg bg-slate-100 p-1 w-full sm:w-auto">
            {(
              [
                ["all", "All"],
                ["pending", "Pending"],
                ["completed", "Completed"],
                ["revision", "Revision"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setStatusFilter(value);
                  resetPaging();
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
            <div className="relative col-span-2 sm:col-span-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  resetPaging();
                }}
                placeholder="Search my tasks..."
                className="w-full sm:w-52 rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <select
              aria-label="Period"
              value={period}
              disabled={statusFilter === "revision"}
              onChange={(e) => {
                setPeriod(e.target.value as PeriodFilter);
                resetPaging();
              }}
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none disabled:opacity-50"
            >
              {PERIODS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Category"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                resetPaging();
              }}
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Categories</option>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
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
                              {task.description}
                            </span>
                            <ItemCountBadge count={getItemCount(task)} />
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <PriorityBadge priority={task.priority} />
                            {task.review_status ? (
                              <ReviewStatusBadge status={task.review_status} />
                            ) : null}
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

            {filteredTasks.length > visibleCount ? (
              <div className="p-4 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Show more ({filteredTasks.length - visibleCount} remaining)
                </button>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
