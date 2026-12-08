"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, Calendar, Plus, UserPlus, X } from "lucide-react";
import {
  MAX_ITEM_COUNT,
  TASK_PRIORITIES,
  parseItemCount,
  type Designer,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

interface AddTaskResponse {
  task: TaskItem;
  integrationResult: {
    status: "synced" | "failed" | "not_configured" | "already_synced";
    message: string;
    externalTaskId?: string | null;
  };
}

interface AddTaskFormProps {
  designers: Designer[];
  onClose: () => void;
  onTaskCreated: (result: AddTaskResponse) => void;
}

function getTodayDateString() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function AddTaskForm({
  designers,
  onClose,
  onTaskCreated,
}: AddTaskFormProps) {
  const activeDesigners = designers.filter((d) => d.is_active);

  const [assignedDate, setAssignedDate] = useState<string>(getTodayDateString);
  const [designerId, setDesignerId] = useState<string>(
    activeDesigners[0]?.id ?? ""
  );
  const [description, setDescription] = useState<string>("");
  const [priority, setPriority] = useState<TaskPriority>("Standard");
  const [itemCount, setItemCount] = useState<string>("1");
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    crypto.randomUUID()
  );

  // Keep selected designer valid if list updates
  const resolvedDesignerId = activeDesigners.some((d) => d.id === designerId)
    ? designerId
    : activeDesigners[0]?.id ?? "";

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  function resetIdempotencyKeyIfNeeded() {
    setFormError(null);
    setIdempotencyKey(crypto.randomUUID());
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    if (!resolvedDesignerId) {
      setFormError(
        "Please add at least one active designer in Design Team first."
      );
      return;
    }

    if (!description.trim()) {
      setFormError("Please enter a work description.");
      return;
    }

    const parsedItemCount = parseItemCount(itemCount);
    if (parsedItemCount === null) {
      setFormError(
        `Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.`
      );
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignedDate,
          designerId: resolvedDesignerId,
          description: description.trim(),
          priority,
          itemCount: parsedItemCount,
          isCompleted,
          idempotencyKey,
        }),
      });

      const payload = (await response.json()) as Partial<AddTaskResponse> & {
        error?: string;
      };

      if (!response.ok || !payload.task || !payload.integrationResult) {
        setFormError(
          payload.error || "Failed to save task. You can safely retry."
        );
        return;
      }

      onTaskCreated({
        task: payload.task,
        integrationResult: payload.integrationResult,
      });
    } catch {
      setFormError(
        "Network error while saving task. Retrying will safely reuse the same submission key to prevent duplicates."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-task-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200">
          <div>
            <h2
              id="add-task-title"
              className="text-base font-semibold text-slate-900"
            >
              Assign New Task
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saves immediately and triggers create-only sync with your existing
              company website.
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close popup"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {formError ? (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          ) : null}

          {activeDesigners.length === 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
              <span>No active designers found. Add a designer before assigning tasks.</span>
              <Link
                href="/team"
                className="inline-flex items-center gap-1.5 shrink-0 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add Designers
              </Link>
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* 1. Date */}
            <div>
              <label
                htmlFor="task-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Date
              </label>
              <div className="relative">
                <Calendar className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="task-date"
                  type="date"
                  required
                  value={assignedDate}
                  onChange={(e) => {
                    setAssignedDate(e.target.value);
                    resetIdempotencyKeyIfNeeded();
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            {/* 2. Designer */}
            <div>
              <label
                htmlFor="task-designer"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Designer
              </label>
              <select
                id="task-designer"
                required
                value={resolvedDesignerId}
                disabled={activeDesigners.length === 0}
                onChange={(e) => {
                  setDesignerId(e.target.value);
                  resetIdempotencyKeyIfNeeded();
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 disabled:text-slate-400"
              >
                {activeDesigners.length === 0 ? (
                  <option value="">No active designers</option>
                ) : (
                  activeDesigners.map((designer) => (
                    <option key={designer.id} value={designer.id}>
                      {designer.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_6.5rem_auto] gap-4 items-end">
            {/* 4. Work Priority / Category (exact order: Major, Complex, Standard, Routine) */}
            <div>
              <label
                htmlFor="task-priority"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Work Priority / Category
              </label>
              <select
                id="task-priority"
                required
                value={priority}
                onChange={(e) => {
                  setPriority(e.target.value as TaskPriority);
                  resetIdempotencyKeyIfNeeded();
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {TASK_PRIORITIES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            {/* Item count (e.g. number of posters delivered under this task) */}
            <div>
              <label
                htmlFor="task-item-count"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Count
              </label>
              <input
                id="task-item-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_ITEM_COUNT}
                step={1}
                required
                value={itemCount}
                onChange={(e) => {
                  setItemCount(e.target.value);
                  resetIdempotencyKeyIfNeeded();
                }}
                title="How many items were delivered under this task (e.g. number of posters)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* 5. Completion Status */}
            <label
              htmlFor="task-completed"
              className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 cursor-pointer hover:bg-slate-100 transition-colors select-none"
            >
              <input
                id="task-completed"
                type="checkbox"
                checked={isCompleted}
                onChange={(e) => {
                  setIsCompleted(e.target.checked);
                  resetIdempotencyKeyIfNeeded();
                }}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="font-medium text-xs sm:text-sm">
                Mark as completed
              </span>
            </label>
          </div>

          {/* 3. Work Description */}
          <div>
            <label
              htmlFor="task-description"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Work Description
            </label>
            <textarea
              id="task-description"
              required
              rows={3}
              autoFocus
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                resetIdempotencyKeyIfNeeded();
              }}
              placeholder="Describe the design deliverable, campaign assets, or revision scope..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-y"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || activeDesigners.length === 0}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{submitting ? "Adding Task..." : "Add Task"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
