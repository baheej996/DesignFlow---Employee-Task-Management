"use client";

/** Due-time choices in 15-minute steps, as "HH:MM". */
const QUARTER_HOURS: string[] = Array.from({ length: 96 }, (_, i) => {
  const hh = String(Math.floor(i / 4)).padStart(2, "0");
  const mm = String((i % 4) * 15).padStart(2, "0");
  return `${hh}:${mm}`;
});

function formatTime(time: string): string {
  const [hh, mm] = time.split(":").map(Number);
  return new Date(2000, 0, 1, hh, mm).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Due-time picker in 15-minute steps. "" means no time (due at end of day).
 * A saved time off the 15-minute grid stays selectable so editing never changes it silently.
 */
export function DueTimeSelect({
  id,
  value,
  onChange,
  disabled,
  className,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const options =
    value && !QUARTER_HOURS.includes(value)
      ? [...QUARTER_HOURS, value].sort()
      : QUARTER_HOURS;

  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      title={disabled ? "Pick a due date first" : undefined}
      className={className}
    >
      <option value="">End of day</option>
      {options.map((time) => (
        <option key={time} value={time}>
          {formatTime(time)}
        </option>
      ))}
    </select>
  );
}
