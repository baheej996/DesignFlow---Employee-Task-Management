"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ArrowRightLeft,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserMinus,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "./ui/PageHeader";
import { formatDate } from "@/lib/format-date";
import {
  WORK_SOURCE_LABELS,
  getLocalDateString,
  isWorkSource,
  type TaskActivity,
  type TaskActivityAction,
} from "@/lib/types";

/*
 * Today's date in the browser's time zone, checked once a minute so the page
 * rolls over at midnight. Null during the server render, which can't know the
 * viewer's time zone.
 */
function subscribeToDate(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}

function useLocalToday(): string | null {
  return useSyncExternalStore(
    subscribeToDate,
    () => getLocalDateString(),
    () => null
  );
}

function previousDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return getLocalDateString(new Date(y, m - 1, d - 1));
}

type Day = "today" | "yesterday";

const DAY_TABS: Array<{ value: Day; label: string }> = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
];

type Filter = "all" | "completed" | "created" | "deleted" | "assignment" | "edited";

const FILTERS: Array<{ value: Filter; label: string; actions: TaskActivityAction[] }> = [
  { value: "all", label: "All", actions: [] },
  { value: "completed", label: "Completed", actions: ["completed", "reopened"] },
  { value: "created", label: "Added", actions: ["created"] },
  { value: "deleted", label: "Deleted", actions: ["deleted"] },
  { value: "assignment", label: "Assigned", actions: ["assigned", "unassigned", "reassigned"] },
  { value: "edited", label: "Edited", actions: ["edited", "description_added"] },
];

const ACTION_STYLE: Record<TaskActivityAction, { icon: LucideIcon; className: string }> = {
  created: { icon: Plus, className: "bg-indigo-50 text-indigo-600" },
  deleted: { icon: Trash2, className: "bg-rose-50 text-rose-600" },
  completed: { icon: CheckCircle2, className: "bg-emerald-50 text-emerald-600" },
  reopened: { icon: RotateCcw, className: "bg-amber-50 text-amber-600" },
  assigned: { icon: UserPlus, className: "bg-sky-50 text-sky-600" },
  unassigned: { icon: UserMinus, className: "bg-slate-100 text-slate-600" },
  reassigned: { icon: ArrowRightLeft, className: "bg-sky-50 text-sky-600" },
  description_added: { icon: FileText, className: "bg-violet-50 text-violet-600" },
  edited: { icon: Pencil, className: "bg-violet-50 text-violet-600" },
};

const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  description: "Description",
  priority: "Category",
  item_count: "Count",
  work_source: "Work type",
  assigned_date: "Assignment date",
  due_date: "Due date",
  due_time: "Due time",
};

function formatTimeOfDay(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "none";
  const text = String(value);
  if (field === "work_source" && isWorkSource(text)) return WORK_SOURCE_LABELS[text];
  if (field === "assigned_date" || field === "due_date") return formatDate(text);
  if (field === "due_time") {
    const [hh, mm] = text.split(":").map(Number);
    return new Date(2000, 0, 1, hh, mm).toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return text;
}

/** "Priority: Standard → Major", or just "Description changed". */
function describeChange(change: { field: string; from: unknown; to: unknown }) {
  const label = FIELD_LABELS[change.field] ?? change.field;
  if (change.field === "description") return "Description changed";
  return `${label}: ${formatValue(change.field, change.from)} → ${formatValue(
    change.field,
    change.to
  )}`;
}

function Sentence({ entry }: { entry: TaskActivity }) {
  const task = <span className="font-medium text-slate-900">{entry.task_label}</span>;
  const who = (name: string | null) => (
    <span className="font-medium text-slate-700">{name ?? "a removed team member"}</span>
  );
  switch (entry.action) {
    case "created":
      return entry.designer_name ? (
        <>Added {task} for {who(entry.designer_name)}</>
      ) : (
        <>Added {task} (unassigned)</>
      );
    case "deleted":
      return <>Deleted {task}</>;
    case "completed":
      return entry.designer_name ? (
        <>Completed {task} by {who(entry.designer_name)}</>
      ) : (
        <>Completed {task}</>
      );
    case "reopened":
      return <>Marked {task} as not completed</>;
    case "assigned":
      return <>Assigned {task} to {who(entry.designer_name)}</>;
    case "unassigned":
      return <>Unassigned {task} from {who(entry.previous_designer_name)}</>;
    case "reassigned":
      return (
        <>
          Moved {task} from {who(entry.previous_designer_name)} to {who(entry.designer_name)}
        </>
      );
    case "description_added":
      return <>Added a description to {task}</>;
    case "edited":
      return <>Edited {task}</>;
  }
}

function DaySection({
  title,
  entries,
  day,
}: {
  title: string;
  entries: TaskActivity[];
  day: Day;
}) {
  return (
    <section
      id={`history-panel-${day}`}
      role="tabpanel"
      aria-labelledby={`history-tab-${day}`}
      className="rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3 sm:px-5">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <span className="text-xs text-slate-500">
          {entries.length} {entries.length === 1 ? "action" : "actions"}
        </span>
      </header>
      {entries.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500 sm:px-5">Nothing happened.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {entries.map((entry) => {
            const { icon: Icon, className } = ACTION_STYLE[entry.action];
            return (
              <li key={entry.id} className="flex gap-3 px-4 py-3 sm:px-5">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${className}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-600 break-words">
                    <Sentence entry={entry} />
                  </p>
                  {entry.action === "edited" && entry.changes?.length ? (
                    <ul className="mt-1 space-y-0.5 text-xs text-slate-500">
                      {entry.changes.map((change) => (
                        <li key={change.field} className="break-words">
                          {describeChange(change)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
                <time
                  dateTime={entry.occurred_at}
                  className="shrink-0 pt-0.5 text-xs tabular-nums text-slate-400"
                >
                  {formatTimeOfDay(entry.occurred_at)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** What happened to the team's tasks today and yesterday. */
export function HistoryView({
  entries,
  loadError,
}: {
  entries: TaskActivity[];
  loadError: string | null;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [day, setDay] = useState<Day>("today");
  const today = useLocalToday();

  const days = useMemo(() => {
    if (!today) return null;
    const yesterday = previousDay(today);
    const actions = FILTERS.find((f) => f.value === filter)?.actions ?? [];
    const byDay: Record<"today" | "yesterday", TaskActivity[]> = { today: [], yesterday: [] };
    for (const entry of entries) {
      if (actions.length > 0 && !actions.includes(entry.action)) continue;
      const day = getLocalDateString(new Date(entry.occurred_at));
      if (day === today) byDay.today.push(entry);
      else if (day === yesterday) byDay.yesterday.push(entry);
    }
    return { ...byDay, yesterdayDate: yesterday };
  }, [entries, filter, today]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="History"
        description="Everything done to your team's tasks today and yesterday. Older history is removed automatically."
        error={loadError}
      />

      <div
        role="tablist"
        aria-label="Day"
        className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 max-sm:flex max-sm:w-full"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          const next: Day = day === "today" ? "yesterday" : "today";
          setDay(next);
          document.getElementById(`history-tab-${next}`)?.focus();
        }}
      >
        {DAY_TABS.map((tab) => {
          const selected = day === tab.value;
          const count = days ? days[tab.value].length : null;
          return (
            <button
              key={tab.value}
              id={`history-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`history-panel-${tab.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setDay(tab.value)}
              className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-1.5 text-sm font-medium transition-colors max-sm:flex-1 ${
                selected
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
              {count !== null ? (
                <span
                  className={`rounded-full px-1.5 text-xs tabular-nums ${
                    selected ? "bg-indigo-100 text-indigo-700" : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            onClick={() => setFilter(f.value)}
            aria-pressed={filter === f.value}
            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              filter === f.value
                ? "border-indigo-600 bg-indigo-600 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {days ? (
        day === "today" ? (
          <DaySection day="today" title={`Today · ${formatDate(today!)}`} entries={days.today} />
        ) : (
          <DaySection
            day="yesterday"
            title={`Yesterday · ${formatDate(days.yesterdayDate)}`}
            entries={days.yesterday}
          />
        )
      ) : (
        <div className="h-32 animate-pulse rounded-2xl bg-slate-100" aria-hidden="true" />
      )}
    </div>
  );
}
