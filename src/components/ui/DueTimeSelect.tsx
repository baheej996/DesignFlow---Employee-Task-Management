"use client";

import { X } from "lucide-react";

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const QUARTER_MINUTES = ["00", "15", "30", "45"];
type Period = "AM" | "PM";

const selectClass =
  "min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed";

function toTime(hour12: number, minute: string, period: Period): string {
  const hh = (hour12 % 12) + (period === "PM" ? 12 : 0);
  return `${String(hh).padStart(2, "0")}:${minute}`;
}

/** Morning hours default to AM; noon through evening default to PM. */
function defaultPeriod(hour12: number): Period {
  return hour12 >= 7 && hour12 <= 11 ? "AM" : "PM";
}

/**
 * Due-time picker with separate hour, minute (15-minute steps) and AM/PM
 * dropdowns. `value` is "HH:MM" (24-hour) or "" for no time, meaning the task
 * is due at the end of the day. A saved minute off the 15-minute grid stays
 * selectable so editing never changes it silently.
 */
export function DueTimeSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const hasTime = value !== "";
  const [hh, mm] = hasTime ? value.split(":") : ["", ""];
  const hour24 = Number(hh);
  const hour12 = hasTime ? hour24 % 12 || 12 : null;
  const minute = hasTime ? mm : "";
  const period: Period = hour24 >= 12 ? "PM" : "AM";
  const minutes =
    minute && !QUARTER_MINUTES.includes(minute)
      ? [...QUARTER_MINUTES, minute].sort()
      : QUARTER_MINUTES;

  return (
    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <select
        id={id}
        aria-label="Due hour"
        value={hour12 ?? ""}
        disabled={disabled}
        onChange={(e) => {
          const h = Number(e.target.value);
          if (!h) return onChange("");
          onChange(
            hasTime ? toTime(h, minute, period) : toTime(h, "00", defaultPeriod(h))
          );
        }}
        title={disabled ? "Pick a due date first" : "Hour"}
        className={`${selectClass} w-14 ${hasTime ? "" : "text-slate-500"}`}
      >
        <option value="">Hr</option>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>

      <span aria-hidden="true" className="text-slate-400">
        :
      </span>

      <select
        aria-label="Due minute"
        value={minute}
        disabled={disabled || !hasTime}
        onChange={(e) => onChange(toTime(hour12 ?? 12, e.target.value, period))}
        title="Minute"
        className={`${selectClass} w-14`}
      >
        {hasTime ? null : <option value="">Min</option>}
        {minutes.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>

      <select
        aria-label="AM or PM"
        value={hasTime ? period : ""}
        disabled={disabled || !hasTime}
        onChange={(e) =>
          onChange(toTime(hour12 ?? 12, minute, e.target.value as Period))
        }
        className={`${selectClass} w-16`}
      >
        {hasTime ? null : <option value="">--</option>}
        <option value="AM">AM</option>
        <option value="PM">PM</option>
      </select>

      {!hasTime && !disabled ? (
        <span className="shrink-0 whitespace-nowrap text-[11px] text-slate-400">
          End of day
        </span>
      ) : null}

      {hasTime && !disabled ? (
        <button
          type="button"
          onClick={() => onChange("")}
          title="Clear time (due at end of day)"
          aria-label="Clear due time"
          className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}
