"use client";

import { useSyncExternalStore } from "react";
import { getDueDeadline, getDueTime, getLocalDateString } from "@/lib/types";

/*
 * One shared one-second clock for every countdown on the page, so a long task
 * list runs a single timer. It only runs while a countdown is mounted.
 */
const listeners = new Set<() => void>();
let now = Date.now();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current time in ms, ticking every second; null during server render and hydration. */
export function useNow(): number | null {
  return useSyncExternalStore(
    subscribe,
    () => now,
    () => null
  );
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "2d 4h", "3h 12m" or "12m 05s". */
function formatDuration(ms: number): string {
  const total = Math.abs(ms);
  const days = Math.floor(total / DAY);
  const hours = Math.floor((total % DAY) / HOUR);
  const minutes = Math.floor((total % HOUR) / MINUTE);
  const seconds = Math.floor((total % MINUTE) / 1000);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

function formatTime(time: string): string {
  const [hh, mm] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "Today, 5:00 PM", "Tomorrow", "Dec 14, 5:00 PM", "Jan 3, 2027". */
function formatDueLabel(dueDate: string, dueTime: string, nowMs: number | null): string {
  const [y, m, d] = dueDate.split("-").map(Number);
  let day: string;
  if (nowMs !== null && dueDate === getLocalDateString(new Date(nowMs))) {
    day = "Today";
  } else if (
    nowMs !== null &&
    dueDate === getLocalDateString(new Date(nowMs + DAY))
  ) {
    day = "Tomorrow";
  } else {
    day = new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(nowMs !== null && y !== new Date(nowMs).getFullYear()
        ? { year: "numeric" }
        : {}),
    });
  }
  return dueTime ? `${day}, ${formatTime(dueTime)}` : day;
}

const STYLES = {
  overdue: "border-rose-300 bg-rose-50 text-rose-700",
  urgent: "border-amber-300 bg-amber-50 text-amber-800",
  soon: "border-amber-200 bg-amber-50/60 text-amber-700",
  upcoming: "border-slate-200 bg-white text-slate-600",
  done: "border-slate-200 bg-slate-50 text-slate-400",
};

/**
 * A task's due date and time with a live countdown, colored by urgency:
 * red when overdue, amber within 24 hours, light amber within 3 days.
 * Hidden when the task has no due date.
 */
export function DueDateBadge({
  task,
}: {
  task: {
    due_date?: string | null;
    due_time?: string | null;
    is_completed: boolean;
  };
}) {
  const nowMs = useNow();
  const deadline = getDueDeadline(task);
  if (!deadline || !task.due_date) return null;

  const dueTime = getDueTime(task);
  const label = formatDueLabel(task.due_date, dueTime, nowMs);
  const fullDate = deadline.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
  const fullTitle = dueTime
    ? `Due ${fullDate} at ${formatTime(dueTime)}`
    : `Due ${fullDate} (end of day)`;

  let style = STYLES.upcoming;
  let countdown: string | null = null;
  let title = fullTitle;

  if (task.is_completed) {
    style = STYLES.done;
    title = `${fullTitle} · completed`;
  } else if (nowMs !== null) {
    const remaining = deadline.getTime() - nowMs;
    if (remaining < 0) {
      style = STYLES.overdue;
      countdown = `${formatDuration(remaining)} overdue`;
    } else {
      style =
        remaining < DAY ? STYLES.urgent : remaining < 3 * DAY ? STYLES.soon : STYLES.upcoming;
      countdown = `${formatDuration(remaining)} left`;
    }
    title = `${fullTitle} · ${countdown}`;
  }

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${style}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="h-2.5 w-2.5 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
      >
        <circle cx="8" cy="8" r="6.25" />
        <path d="M8 4.75V8l2.25 1.5" strokeLinecap="round" />
      </svg>
      <span>Due {label}</span>
      {countdown ? (
        <>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="font-semibold tabular-nums">{countdown}</span>
        </>
      ) : null}
    </span>
  );
}
