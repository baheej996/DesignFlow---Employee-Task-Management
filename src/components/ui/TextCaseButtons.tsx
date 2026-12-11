"use client";

export type TextCase = "upper" | "lower" | "sentence";

/** Lowercases text, then capitalizes the first letter of each sentence. */
export function toSentenceCase(text: string): string {
  return text
    .toLowerCase()
    .replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (_, before: string, letter: string) =>
      before + letter.toUpperCase()
    );
}

export function applyTextCase(text: string, mode: TextCase): string {
  if (mode === "upper") return text.toUpperCase();
  if (mode === "lower") return text.toLowerCase();
  return toSentenceCase(text);
}

const OPTIONS: { mode: TextCase; label: string; title: string }[] = [
  { mode: "upper", label: "ABC", title: "UPPERCASE" },
  { mode: "lower", label: "abc", title: "lowercase" },
  { mode: "sentence", label: "Abc", title: "Sentence case" },
];

/** Small buttons that convert a text field's value to another letter case. */
export function TextCaseButtons({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label="Change letter case"
      className="inline-flex rounded-md border border-slate-200 bg-white p-0.5"
    >
      {OPTIONS.map((option) => (
        <button
          key={option.mode}
          type="button"
          disabled={disabled || !value}
          onClick={() => onChange(applyTextCase(value, option.mode))}
          title={option.title}
          aria-label={option.title}
          className="rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 hover:bg-slate-100 hover:text-indigo-700 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-500 transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
