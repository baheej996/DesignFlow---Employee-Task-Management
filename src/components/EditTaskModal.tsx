"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { WorkSourceToggle } from "./AddTaskForm";
import { AttachWorkButton } from "./ui/AttachWorkButton";
import { DueTimeSelect } from "./ui/DueTimeSelect";
import { TextCaseButtons } from "./ui/TextCaseButtons";
import {
  MAX_ITEM_COUNT,
  MAX_TITLE_LENGTH,
  TASK_PRIORITIES,
  completedAtForDate,
  getCompletedDate,
  getDueTime,
  getItemCount,
  getLocalDateString,
  getWorkSource,
  parseItemCount,
  type Designer,
  type TaskItem,
  type TaskPriority,
  type WorkSource,
} from "@/lib/types";

interface EditTaskModalProps {
  task: TaskItem;
  designers: Designer[];
  onClose: () => void;
  onSave: (updatedTask: TaskItem) => void;
  onError: (message: string) => void;
}

export function EditTaskModal({
  task,
  designers,
  onClose,
  onSave,
  onError,
}: EditTaskModalProps) {
  const [assignedDate, setAssignedDate] = useState(task.assigned_date);
  // "" means unassigned.
  const [designerId, setDesignerId] = useState(task.designer_id ?? "");
  const [title, setTitle] = useState(task.title ?? "");
  const [description, setDescription] = useState(task.description);
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [itemCount, setItemCount] = useState(String(getItemCount(task)));
  const [workSource, setWorkSource] = useState<WorkSource>(getWorkSource(task));
  // "" means no due date.
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  // "HH:MM"; "" means end of the due day.
  const [dueTime, setDueTime] = useState(getDueTime(task));
  const [isCompleted, setIsCompleted] = useState(task.is_completed);
  const [today] = useState(() => getLocalDateString());
  // The day the work report lists the task on; today for a task being completed now.
  const initialDoneDate = task.is_completed ? getCompletedDate(task) : today;
  const [doneDate, setDoneDate] = useState(initialDoneDate);
  const [syncToErp, setSyncToErp] = useState(Boolean(task.sync_to_erp));
  const onErp = task.external_sync_status === "synced" && Boolean(task.sync_to_erp);
  const [saving, setSaving] = useState(false);
  // A description is being written from an attached file.
  const [describing, setDescribing] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);

  // Include inactive designer if the task is currently assigned to them
  const selectableDesigners = designers.filter(
    (d) => d.is_active || d.id === task.designer_id
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (describing) {
      onError("Wait for the work description to finish writing.");
      return;
    }
    if (!title.trim() && !description.trim()) {
      onError("Enter a work title or a work description.");
      return;
    }

    const parsedItemCount = parseItemCount(itemCount);
    if (parsedItemCount === null) {
      onError(`Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.`);
      return;
    }

    if (dueDate && dueDate < assignedDate) {
      onError("Due date cannot be before the assignment date.");
      return;
    }

    if (isCompleted && (!doneDate || doneDate > today)) {
      onError("Choose the day the work was done (today or earlier).");
      return;
    }
    // Sent only when the report day changes, so other edits keep the task where it is.
    const sendDoneDate = isCompleted && doneDate !== initialDoneDate;
    if (
      isCompleted &&
      doneDate < assignedDate &&
      (sendDoneDate || assignedDate !== task.assigned_date)
    ) {
      onError("The Done On day cannot be before the assignment date.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assignedDate,
          designerId: designerId || null,
          // Only sent when changed, so editing keeps working before migration 0011.
          ...(title.trim() !== (task.title ?? "").trim()
            ? { title: title.trim() || null }
            : {}),
          description: description.trim(),
          priority,
          // Only sent when changed, so editing keeps working before migration 0004.
          ...(parsedItemCount !== getItemCount(task)
            ? { itemCount: parsedItemCount }
            : {}),
          // Only sent when changed, so editing keeps working before migration 0006.
          ...(workSource !== getWorkSource(task) ? { workSource } : {}),
          // Only sent when changed, so editing keeps working before migration 0008.
          ...(dueDate !== (task.due_date ?? "")
            ? { dueDate: dueDate || null }
            : {}),
          // Only sent when changed, so editing keeps working before migration 0009.
          ...(dueDate && dueTime !== getDueTime(task)
            ? { dueTime: dueTime || null }
            : {}),
          // Only sent when changed, so editing keeps working before migration 0010.
          ...(syncToErp !== Boolean(task.sync_to_erp) ? { syncToErp } : {}),
          isCompleted,
          ...(sendDoneDate ? { completedAt: completedAtForDate(doneDate) } : {}),
        }),
      });

      const data = (await response.json()) as {
        task?: TaskItem;
        error?: string;
      };

      if (!response.ok || !data.task) {
        onError(data.error || "Failed to update task.");
        return;
      }

      onSave(data.task);
    } catch {
      onError("Network error while updating task.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-task-title"
        className="w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3
            id="edit-task-title"
            className="text-base font-semibold text-slate-900"
          >
            Edit Task Details
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="edit-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Assignment Date
              </label>
              <input
                id="edit-date"
                type="date"
                required
                value={assignedDate}
                onChange={(e) => setAssignedDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="edit-designer"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Assigned Team Member
              </label>
              <select
                id="edit-designer"
                value={designerId}
                onChange={(e) => setDesignerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="">Unassigned</option>
                {selectableDesigners.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.is_active ? "" : " (Archived)"}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-due-date"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Due Date{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="edit-due-date"
                type="date"
                min={assignedDate}
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (!e.target.value) setDueTime("");
                }}
                className={`w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 ${
                  dueDate ? "text-slate-900" : "text-slate-400"
                }`}
              />
            </div>

            <div>
              <label
                htmlFor="edit-due-time"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Due Time
              </label>
              <DueTimeSelect
                id="edit-due-time"
                disabled={!dueDate}
                value={dueTime}
                onChange={setDueTime}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_6.5rem_auto] gap-4 items-end">
            <div>
              <label
                htmlFor="edit-priority"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Work Priority / Category
              </label>
              <select
                id="edit-priority"
                required
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-item-count"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Count
              </label>
              <input
                id="edit-item-count"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_ITEM_COUNT}
                step={1}
                required
                value={itemCount}
                onChange={(e) => setItemCount(e.target.value)}
                title="How many items were delivered under this task (e.g. number of posters)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <label
              htmlFor="edit-completed"
              className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 cursor-pointer hover:bg-slate-100"
            >
              <input
                id="edit-completed"
                type="checkbox"
                checked={isCompleted}
                onChange={(e) => setIsCompleted(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="font-medium text-xs sm:text-sm">
                Completed
              </span>
            </label>
          </div>

          {isCompleted ? (
            <div className="grid grid-cols-1 sm:grid-cols-[12rem_1fr] gap-x-4 gap-y-1.5 items-end">
              <div>
                <label
                  htmlFor="edit-done-on"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Done On
                </label>
                <input
                  id="edit-done-on"
                  type="date"
                  required
                  min={assignedDate}
                  max={today}
                  value={doneDate}
                  onChange={(e) => setDoneDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
              <p className="text-xs text-slate-500 sm:pb-2.5">
                The work report lists this task on this day. Change it if the work was
                finished on an earlier day.
              </p>
            </div>
          ) : null}

          <div>
            <span
              id="edit-source-label"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Work Type
            </span>
            <WorkSourceToggle
              labelledBy="edit-source-label"
              value={workSource}
              onChange={setWorkSource}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="edit-work-title"
                className="block text-xs font-medium text-slate-700"
              >
                Work Title
              </label>
              <TextCaseButtons
                value={title}
                disabled={saving}
                onChange={setTitle}
              />
            </div>
            <input
              id="edit-work-title"
              type="text"
              maxLength={MAX_TITLE_LENGTH}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Diwali sale poster"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="edit-description"
                className="block text-xs font-medium text-slate-700"
              >
                Work Description{" "}
                <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <div className="flex items-center gap-1.5">
                <AttachWorkButton
                  disabled={saving}
                  onBusyChange={(busy) => {
                    setDescribing(busy);
                    if (busy) setAttachError(null);
                  }}
                  onDescription={(text) => {
                    setDescription(text);
                    document.getElementById("edit-description")?.focus();
                  }}
                  onError={setAttachError}
                />
                <TextCaseButtons
                  value={description}
                  disabled={saving}
                  onChange={setDescription}
                />
              </div>
            </div>
            <textarea
              id="edit-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {attachError ? (
              <p role="alert" className="mt-1.5 text-xs text-rose-600">
                {attachError}
              </p>
            ) : null}
          </div>

          <label
            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm select-none ${
              onErp
                ? "border-emerald-200 bg-emerald-50/60 text-emerald-900"
                : "border-slate-200 bg-slate-50 text-slate-700 cursor-pointer hover:bg-slate-100"
            }`}
          >
            <input
              type="checkbox"
              checked={onErp || syncToErp}
              disabled={onErp}
              onChange={(e) => setSyncToErp(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span className="text-xs sm:text-sm">
              <span className="font-medium">Also add to company ERP</span>
              <span className="block text-[11px] text-slate-500">
                {onErp
                  ? "Already added to the ERP. Changes saved here stay in DesignFlow and don't update the ERP."
                  : designerId
                    ? "The task is created on erp.vandmark.com when you save."
                    : "It will be created on erp.vandmark.com once a team member is assigned."}
              </span>
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || describing}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
