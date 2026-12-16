"use client";

import { useEffect, useRef } from "react";
import { AlertTriangle } from "lucide-react";

/** Blocking "are you sure?" popup, optionally with a second choice. */
export function ConfirmDialog({
  title,
  confirmLabel,
  otherChoice,
  busy,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  otherChoice?: { label: string; onClick: () => void };
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl backdrop:bg-slate-900/40"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 id="confirm-title" className="text-base font-semibold text-slate-900 break-words">
            {title}
          </h2>
          <div className="mt-2 space-y-2 text-sm text-slate-600">{children}</div>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
        >
          Cancel
        </button>
        {otherChoice ? (
          <button
            type="button"
            disabled={busy}
            onClick={otherChoice.onClick}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
          >
            {otherChoice.label}
          </button>
        ) : null}
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
        >
          {busy ? "Please wait..." : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
