"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info, Undo2, X } from "lucide-react";

/** How long a popup with an Undo button stays, so there is time to press it. */
export const UNDO_TOAST_MS = 8000;

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastNotification {
  id: string;
  tone: "success" | "warning" | "error" | "info";
  title: string;
  detail: string;
  /** A button in the popup, such as Undo. Pressing it closes the popup. */
  action?: ToastAction;
}

/**
 * One auto-dismissing notification; errors, warnings and popups with an Undo
 * button stay a little longer.
 */
export function useToast() {
  const [toast, setToast] = useState<ToastNotification | null>(null);

  useEffect(() => {
    if (!toast) return;
    const duration = toast.action
      ? UNDO_TOAST_MS
      : toast.tone === "error" || toast.tone === "warning"
        ? 6000
        : 4000;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, duration);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((next: Omit<ToastNotification, "id">) => {
    setToast({ ...next, id: crypto.randomUUID() });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);

  return { toast, showToast, dismissToast };
}

/** Floating popup for the current notification. */
export function ToastPopup({
  toast,
  onDismiss,
}: {
  toast: ToastNotification | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 sm:w-full sm:max-w-sm z-[60] flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg backdrop-blur-xs transition-all ${
        toast.tone === "success"
          ? "border-emerald-200 bg-emerald-50/95 text-emerald-950"
          : toast.tone === "warning"
          ? "border-amber-200 bg-amber-50/95 text-amber-950"
          : toast.tone === "error"
          ? "border-rose-200 bg-rose-50/95 text-rose-950"
          : "border-sky-200 bg-sky-50/95 text-sky-950"
      }`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {toast.tone === "success" ? (
          <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
        ) : toast.tone === "warning" || toast.tone === "error" ? (
          <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
        ) : (
          <Info className="h-4.5 w-4.5 text-sky-600 shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <p className="font-semibold text-xs sm:text-sm">{toast.title}</p>
          <p className="text-xs opacity-90 mt-0.5 break-words">{toast.detail}</p>
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              const action = toast.action;
              onDismiss();
              action?.onClick();
            }}
            className="inline-flex items-center gap-1 rounded-md border border-current/25 bg-white/70 px-2 py-1 text-xs font-semibold hover:bg-white cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
            {toast.action.label}
          </button>
        ) : null}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="rounded-md p-1 opacity-70 hover:opacity-100 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
