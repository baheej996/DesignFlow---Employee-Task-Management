"use client";

import { useRef } from "react";
import { MoreHorizontal } from "lucide-react";

export interface SheetAction {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

/** A "⋯" button that opens its actions at the bottom of a phone screen. */
export function ActionSheet({
  title,
  actions,
  className = "",
}: {
  title: string;
  actions: SheetAction[];
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const itemClass =
    "block w-full rounded-lg px-4 py-3.5 text-left text-sm font-medium disabled:opacity-50 cursor-pointer";

  return (
    <div className={className}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Actions for ${title}`}
        onClick={() => ref.current?.showModal()}
        className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>
      <dialog
        ref={ref}
        aria-label={`Actions for ${title}`}
        // Only the dimmed area around the list reports the dialog itself as the target.
        onClick={(e) => {
          if (e.target === e.currentTarget) ref.current?.close();
        }}
        className="m-0 mt-auto w-full max-w-none rounded-t-2xl border-t border-slate-200 bg-white p-0 shadow-xl backdrop:bg-slate-900/40"
      >
        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <p className="truncate px-4 py-2 text-xs font-medium text-slate-500">{title}</p>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              disabled={action.disabled}
              onClick={() => {
                ref.current?.close();
                action.onClick();
              }}
              className={`${itemClass} ${
                action.danger
                  ? "text-rose-600 hover:bg-rose-50"
                  : "text-slate-800 hover:bg-slate-50"
              }`}
            >
              {action.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className={`${itemClass} mt-1 border-t border-slate-100 text-slate-500 hover:bg-slate-50`}
          >
            Cancel
          </button>
        </div>
      </dialog>
    </div>
  );
}
