"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  Copy,
  Plus,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { AttachWorkButton } from "./ui/AttachWorkButton";
import { DueTimeSelect } from "./ui/DueTimeSelect";
import { TextCaseButtons } from "./ui/TextCaseButtons";
import {
  MAX_BULK_TASKS,
  MAX_ITEM_COUNT,
  MAX_TITLE_LENGTH,
  TASK_PRIORITIES,
  WORK_SOURCES,
  WORK_SOURCE_LABELS,
  completedAtForDate,
  getLocalDateString,
  parseItemCount,
  type Designer,
  type TaskItem,
  type TaskPriority,
  type WorkSource,
} from "@/lib/types";

interface AddTasksResponse {
  tasks: TaskItem[];
}

interface AddTaskFormProps {
  designers: Designer[];
  onClose: () => void;
  onTasksCreated: (result: AddTasksResponse) => void;
}

interface TaskRow {
  /** Stable React key for the row. */
  rowId: string;
  /** Submission key; renewed whenever the row changes so edits are not deduplicated away. */
  idempotencyKey: string;
  designerId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  itemCount: string;
  workSource: WorkSource;
  /** "" means no due date. */
  dueDate: string;
  /** "HH:MM"; "" means end of the due day. */
  dueTime: string;
  /** Also create this task on the company ERP. */
  syncToErp: boolean;
}

const ERP_PREF_KEY = "designflow.syncToErp";

/** The last "Add to ERP" choice, so new tasks start the way the manager left it. */
function getErpPreference(): boolean {
  try {
    return localStorage.getItem(ERP_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

function saveErpPreference(value: boolean) {
  try {
    localStorage.setItem(ERP_PREF_KEY, value ? "1" : "0");
  } catch {
    // Storage unavailable: the choice just isn't remembered.
  }
}

function newRow(base?: Partial<TaskRow>): TaskRow {
  return {
    designerId: "",
    priority: "Standard",
    workSource: "inhouse",
    dueDate: "",
    dueTime: "",
    syncToErp: false,
    ...base,
    title: base?.title ?? "",
    description: base?.description ?? "",
    itemCount: base?.itemCount ?? "1",
    rowId: crypto.randomUUID(),
    idempotencyKey: crypto.randomUUID(),
  };
}

const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 disabled:text-slate-400";

export function AddTaskForm({
  designers,
  onClose,
  onTasksCreated,
}: AddTaskFormProps) {
  const activeDesigners = designers.filter((d) => d.is_active);
  // New tasks start as Unassigned ("").
  const defaultDesignerId = "";

  const [assignedDate, setAssignedDate] = useState<string>(() => getLocalDateString());
  const [isCompleted, setIsCompleted] = useState<boolean>(false);
  const [rows, setRows] = useState<TaskRow[]>(() => [
    newRow({ designerId: defaultDesignerId, syncToErp: getErpPreference() }),
  ]);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Rows whose description is being written from an attached file.
  const [describingRows, setDescribingRows] = useState<string[]>([]);
  // On phones, jumping to the title would hide the first fields and open the keyboard.
  const [focusTitle] = useState(() => !window.matchMedia("(max-width: 639px)").matches);
  const focusRowId = useRef<string | null>(null);

  function setDescribing(rowId: string, busy: boolean) {
    if (busy) setFormError(null);
    setDescribingRows((prev) =>
      busy ? [...prev, rowId] : prev.filter((r) => r !== rowId)
    );
  }

  // "" means unassigned. Keep a row's designer valid if the designer list changes.
  function resolveDesignerId(id: string) {
    if (id === "") return "";
    return activeDesigners.some((d) => d.id === id) ? id : defaultDesignerId;
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, submitting]);

  // Focus the title of a row that was just added.
  useEffect(() => {
    if (!focusRowId.current) return;
    document
      .getElementById(`task-title-${focusRowId.current}`)
      ?.focus();
    focusRowId.current = null;
  }, [rows]);

  function updateRow(rowId: string, patch: Partial<TaskRow>) {
    setFormError(null);
    setRows((prev) =>
      prev.map((row) =>
        row.rowId === rowId
          ? { ...row, ...patch, idempotencyKey: crypto.randomUUID() }
          : row
      )
    );
  }

  /** Shared fields changed: every row becomes a new submission. */
  function renewAllKeys() {
    setFormError(null);
    setRows((prev) =>
      prev.map((row) => ({ ...row, idempotencyKey: crypto.randomUUID() }))
    );
  }

  function addRow(copyFrom?: TaskRow) {
    if (rows.length >= MAX_BULK_TASKS) return;
    const last = copyFrom ?? rows[rows.length - 1];
    // A new row reuses the previous row's designer, category, work type and
    // due date; a duplicated row also copies its description and count.
    const row = newRow({
      designerId: last ? resolveDesignerId(last.designerId) : defaultDesignerId,
      priority: last?.priority,
      workSource: last?.workSource,
      dueDate: last?.dueDate,
      dueTime: last?.dueTime,
      syncToErp: last?.syncToErp,
      ...(copyFrom
        ? {
            title: copyFrom.title,
            description: copyFrom.description,
            itemCount: copyFrom.itemCount,
          }
        : {}),
    });
    focusRowId.current = row.rowId;
    setFormError(null);
    setRows((prev) => {
      if (!copyFrom) return [...prev, row];
      const index = prev.findIndex((r) => r.rowId === copyFrom.rowId);
      return [...prev.slice(0, index + 1), row, ...prev.slice(index + 1)];
    });
  }

  function removeRow(rowId: string) {
    setFormError(null);
    setRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.rowId !== rowId) : prev
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (describingRows.length > 0) {
      setFormError("Wait for the work description to finish writing.");
      return;
    }

    const payload = [];
    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i];
      const label = rows.length > 1 ? `Task ${i + 1}: ` : "";
      if (!row.title.trim()) {
        setFormError(`${label}Please enter a work title.`);
        return;
      }
      const parsedItemCount = parseItemCount(row.itemCount);
      if (parsedItemCount === null) {
        setFormError(
          `${label}Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.`
        );
        return;
      }
      if (row.dueDate && row.dueDate < assignedDate) {
        setFormError(`${label}Due date cannot be before the assignment date.`);
        return;
      }
      payload.push({
        assignedDate,
        designerId: resolveDesignerId(row.designerId) || null,
        title: row.title.trim(),
        description: row.description.trim(),
        priority: row.priority,
        itemCount: parsedItemCount,
        workSource: row.workSource,
        dueDate: row.dueDate || null,
        dueTime: (row.dueDate && row.dueTime) || null,
        syncToErp: row.syncToErp,
        isCompleted,
        // Work logged for an earlier day counts as done on that day.
        ...(isCompleted && assignedDate < getLocalDateString()
          ? { completedAt: completedAtForDate(assignedDate) }
          : {}),
        idempotencyKey: row.idempotencyKey,
      });
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tasks: payload }),
      });

      const data = (await response.json()) as Partial<AddTasksResponse> & {
        error?: string;
      };

      if (!response.ok || !data.tasks) {
        setFormError(data.error || "Failed to save tasks. You can safely retry.");
        return;
      }

      onTasksCreated({ tasks: data.tasks });
    } catch {
      setFormError(
        "Network error while saving tasks. Retrying will safely reuse the same submission keys to prevent duplicates."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const taskCount = rows.length;
  const noDesigners = activeDesigners.length === 0;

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
        className="w-full max-w-3xl max-h-[calc(100dvh-2rem)] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-4 px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-200">
          <div>
            <h2
              id="add-task-title"
              className="text-base font-semibold text-slate-900"
            >
              Assign New Tasks
            </h2>
            <p className="hidden sm:block text-xs text-slate-500 mt-0.5">
              Add one task or several at once. Each task can go to a different
              team member and be marked as in-house or outsourced work.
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

        <form
          onSubmit={handleSubmit}
          className="flex flex-col min-h-0 flex-1"
        >
          <div className="p-4 sm:p-6 space-y-4 overflow-y-auto">
            {formError ? (
              <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            ) : null}

            {noDesigners ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-xs text-indigo-900">
                <span>
                  No active team members found. Tasks will be saved as Unassigned
                  until you add a team member.
                </span>
                <Link
                  href="/team"
                  className="inline-flex items-center gap-1.5 shrink-0 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Team Members
                </Link>
              </div>
            ) : null}

            {/* Shared fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label
                  htmlFor="task-date"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Date {taskCount > 1 ? "(all tasks)" : ""}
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
                      renewAllKeys();
                    }}
                    className={`${inputClass} pl-9`}
                  />
                </div>
              </div>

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
                    renewAllKeys();
                  }}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="font-medium text-xs sm:text-sm">
                  {taskCount > 1
                    ? "Mark all as completed"
                    : "Mark as completed"}
                </span>
              </label>
            </div>

            {/* Task rows */}
            <ol className="space-y-3">
              {rows.map((row, index) => {
                const designerId = resolveDesignerId(row.designerId);
                const id = row.rowId;
                return (
                  <li
                    key={id}
                    className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">
                        Task {index + 1}
                      </span>
                      <div className="flex items-center gap-0.5">
                        <label
                          title="Also create this task on the company ERP (erp.vandmark.com)"
                          className={`mr-1.5 inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer select-none transition-colors ${
                            row.syncToErp
                              ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                              : "border-slate-200 bg-white text-slate-500 hover:text-slate-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={row.syncToErp}
                            disabled={submitting}
                            onChange={(e) => {
                              updateRow(id, { syncToErp: e.target.checked });
                              saveErpPreference(e.target.checked);
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          Add to ERP
                        </label>
                        <button
                          type="button"
                          disabled={submitting || taskCount >= MAX_BULK_TASKS}
                          onClick={() => addRow(row)}
                          title="Duplicate this task"
                          aria-label={`Duplicate task ${index + 1}`}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-indigo-600 disabled:opacity-40 transition-colors cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        {taskCount > 1 ? (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => removeRow(id)}
                            title="Remove this task"
                            aria-label={`Remove task ${index + 1}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_4.75rem_auto] gap-3 items-end">
                      <div className="col-span-2 sm:col-span-1 min-w-0">
                        <label
                          htmlFor={`task-designer-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Team Member
                        </label>
                        <select
                          id={`task-designer-${id}`}
                          value={designerId}
                          onChange={(e) =>
                            updateRow(id, { designerId: e.target.value })
                          }
                          className={`${inputClass} ${
                            designerId === "" ? "text-slate-500" : ""
                          }`}
                        >
                          <option value="">Unassigned</option>
                          {activeDesigners.map((designer) => (
                            <option key={designer.id} value={designer.id}>
                              {designer.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`task-priority-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Category
                        </label>
                        <select
                          id={`task-priority-${id}`}
                          required
                          value={row.priority}
                          onChange={(e) =>
                            updateRow(id, {
                              priority: e.target.value as TaskPriority,
                            })
                          }
                          className={inputClass}
                        >
                          {TASK_PRIORITIES.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="min-w-0">
                        <label
                          htmlFor={`task-item-count-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Count
                        </label>
                        <input
                          id={`task-item-count-${id}`}
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={MAX_ITEM_COUNT}
                          step={1}
                          required
                          value={row.itemCount}
                          onChange={(e) =>
                            updateRow(id, { itemCount: e.target.value })
                          }
                          title="How many items were delivered under this task (e.g. number of posters)"
                          className={inputClass}
                        />
                      </div>

                      <div className="col-span-2 sm:col-span-1">
                        <span
                          id={`task-source-label-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Work Type
                        </span>
                        <WorkSourceToggle
                          labelledBy={`task-source-label-${id}`}
                          value={row.workSource}
                          onChange={(workSource) => updateRow(id, { workSource })}
                        />
                      </div>

                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-[10rem_auto] sm:justify-start gap-3 items-end">
                      <div className="min-w-0">
                        <label
                          htmlFor={`task-due-date-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Due Date{" "}
                          <span className="font-normal text-slate-400">
                            (optional)
                          </span>
                        </label>
                        <input
                          id={`task-due-date-${id}`}
                          type="date"
                          min={assignedDate}
                          value={row.dueDate}
                          onChange={(e) =>
                            updateRow(id, {
                              dueDate: e.target.value,
                              ...(e.target.value ? {} : { dueTime: "" }),
                            })
                          }
                          className={`${inputClass} ${
                            row.dueDate ? "" : "text-slate-400"
                          }`}
                        />
                      </div>

                      {/* Phones show the time once there is a date to go with it. */}
                      <div className={`min-w-0 ${row.dueDate ? "" : "max-sm:hidden"}`}>
                        <label
                          htmlFor={`task-due-time-${id}`}
                          className="block text-xs font-medium text-slate-700 mb-1.5"
                        >
                          Due Time
                        </label>
                        <DueTimeSelect
                          id={`task-due-time-${id}`}
                          disabled={!row.dueDate}
                          value={row.dueTime}
                          onChange={(dueTime) => updateRow(id, { dueTime })}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor={`task-title-${id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Work Title{" "}
                          <span className="font-normal text-slate-400">
                            (also the ERP task title)
                          </span>
                        </label>
                        <TextCaseButtons
                          value={row.title}
                          disabled={submitting}
                          onChange={(title) => updateRow(id, { title })}
                        />
                      </div>
                      <input
                        id={`task-title-${id}`}
                        type="text"
                        required
                        maxLength={MAX_TITLE_LENGTH}
                        autoFocus={index === 0 && focusTitle}
                        value={row.title}
                        onChange={(e) => updateRow(id, { title: e.target.value })}
                        placeholder="e.g. Diwali sale poster"
                        className={`${inputClass} placeholder:text-slate-400`}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label
                          htmlFor={`task-description-${id}`}
                          className="block text-xs font-medium text-slate-700"
                        >
                          Work Description{" "}
                          <span className="font-normal text-slate-400">
                            (optional)
                          </span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <AttachWorkButton
                            disabled={submitting}
                            onBusyChange={(busy) => setDescribing(id, busy)}
                            onDescription={(description) => {
                              updateRow(id, { description });
                              document
                                .getElementById(`task-description-${id}`)
                                ?.focus();
                            }}
                            onError={(message) =>
                              setFormError(
                                rows.length > 1
                                  ? `Task ${index + 1}: ${message}`
                                  : message
                              )
                            }
                          />
                          <TextCaseButtons
                            value={row.description}
                            disabled={submitting}
                            onChange={(description) =>
                              updateRow(id, { description })
                            }
                          />
                        </div>
                      </div>
                      <textarea
                        id={`task-description-${id}`}
                        rows={2}
                        value={row.description}
                        onChange={(e) =>
                          updateRow(id, { description: e.target.value })
                        }
                        placeholder="Describe the work, what to deliver, or what to change..."
                        className={`${inputClass} placeholder:text-slate-400 resize-y`}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>

            <button
              type="button"
              disabled={submitting || taskCount >= MAX_BULK_TASKS}
              onClick={() => addRow()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {taskCount >= MAX_BULK_TASKS
                ? `Up to ${MAX_BULK_TASKS} tasks at once`
                : "Add Another Task"}
            </button>
          </div>

          <div className="flex items-center justify-end gap-2.5 px-6 py-4 border-t border-slate-200 bg-white">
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
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>
                {submitting
                  ? taskCount > 1
                    ? "Adding Tasks..."
                    : "Adding Task..."
                  : taskCount > 1
                    ? `Add ${taskCount} Tasks`
                    : "Add Task"}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** Segmented In-house / Outsource choice. */
export function WorkSourceToggle({
  value,
  onChange,
  labelledBy,
}: {
  value: WorkSource;
  onChange: (value: WorkSource) => void;
  labelledBy?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="inline-flex h-[38px] items-center rounded-lg border border-slate-300 bg-white p-0.5"
    >
      {WORK_SOURCES.map((source) => {
        const selected = value === source;
        return (
          <button
            key={source}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(source)}
            className={`h-full whitespace-nowrap px-3 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              selected
                ? source === "outsource"
                  ? "bg-orange-500 text-white shadow-xs"
                  : "bg-indigo-600 text-white shadow-xs"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            }`}
          >
            {WORK_SOURCE_LABELS[source]}
          </button>
        );
      })}
    </div>
  );
}
