import { getDueTime, getItemCount, getWorkSource, type TaskItem } from "@/lib/types";

/**
 * The PATCH body that puts a task back the way it was before a change, or null
 * when the change can't be undone safely:
 * - nothing changed;
 * - the change sent the task to the company ERP (undo never touches the ERP);
 * - putting it back would send the task to the ERP.
 * Only the fields that differ are sent, so it works before every migration is run.
 */
export function buildUndoBody(
  before: TaskItem,
  after: TaskItem
): Record<string, unknown> | null {
  if (
    before.external_sync_status !== after.external_sync_status ||
    (before.external_task_id ?? null) !== (after.external_task_id ?? null)
  ) {
    return null;
  }

  const body: Record<string, unknown> = {};

  if (before.assigned_date !== after.assigned_date) {
    body.assignedDate = before.assigned_date;
  }
  if ((before.designer_id ?? null) !== (after.designer_id ?? null)) {
    body.designerId = before.designer_id ?? null;
  }
  if ((before.title ?? "").trim() !== (after.title ?? "").trim()) {
    body.title = before.title?.trim() || null;
  }
  if ((before.description ?? "").trim() !== (after.description ?? "").trim()) {
    body.description = (before.description ?? "").trim();
  }
  if (before.priority !== after.priority) {
    body.priority = before.priority;
  }
  if (getItemCount(before) !== getItemCount(after)) {
    body.itemCount = getItemCount(before);
  }
  if (getWorkSource(before) !== getWorkSource(after)) {
    body.workSource = getWorkSource(before);
  }
  if ((before.due_date ?? null) !== (after.due_date ?? null)) {
    body.dueDate = before.due_date ?? null;
  }
  if (before.due_date && getDueTime(before) !== getDueTime(after)) {
    body.dueTime = getDueTime(before) || null;
  }
  if (Boolean(before.sync_to_erp) !== Boolean(after.sync_to_erp)) {
    body.syncToErp = Boolean(before.sync_to_erp);
  }
  if (before.is_completed !== after.is_completed) {
    body.isCompleted = before.is_completed;
    // Reopening and undoing it keeps the original "Done On" time.
    if (before.is_completed && before.completed_at) {
      body.completedAt = before.completed_at;
    }
  } else if (
    before.is_completed &&
    before.completed_at &&
    before.completed_at !== after.completed_at
  ) {
    body.completedAt = before.completed_at;
  }

  if (Object.keys(body).length === 0) return null;

  // The server sends a task to the ERP when it gets a team member, or when the
  // ERP option is switched on, and it isn't there yet. Undo must never do that.
  const restoredDesigner = before.designer_id ?? null;
  if (
    before.sync_to_erp &&
    restoredDesigner &&
    after.external_sync_status !== "synced" &&
    ("designerId" in body || body.syncToErp === true)
  ) {
    return null;
  }

  return body;
}

/** Sends an undo built by buildUndoBody and returns the restored task. */
export async function restoreTask(
  taskId: string,
  body: Record<string, unknown>
): Promise<TaskItem> {
  const response = await fetch(`/api/tasks/${taskId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { task?: TaskItem; error?: string };
  if (!response.ok || !data.task) {
    throw new Error(data.error || "Couldn't undo the change.");
  }
  return data.task;
}
