"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UNDO_TOAST_MS, type ToastAction, type ToastNotification } from "./ui/Toast";
import { buildUndoBody, restoreTask } from "@/lib/tasks/undo";
import { getTaskText, type TaskItem } from "@/lib/types";

type ShowToast = (toast: Omit<ToastNotification, "id">) => void;

function taskName(task: TaskItem) {
  return task.title?.trim() || getTaskText(task);
}

/**
 * Undo for a change to a task: gives the Undo button for the popup shown after
 * the change, or nothing when the change can't be undone safely.
 */
export function useTaskUndo({
  showToast,
  onRestored,
}: {
  showToast: ShowToast;
  /** Called with the task as it is after the undo. */
  onRestored: (task: TaskItem) => void;
}) {
  const onRestoredRef = useRef(onRestored);
  useEffect(() => {
    onRestoredRef.current = onRestored;
  });

  return useCallback(
    (before: TaskItem, after: TaskItem): ToastAction | undefined => {
      const body = buildUndoBody(before, after);
      if (!body) return undefined;
      return {
        label: "Undo",
        onClick: async () => {
          try {
            const restored = await restoreTask(before.id, body);
            onRestoredRef.current(restored);
            showToast({
              tone: "info",
              title: "Change Undone",
              detail: `"${taskName(restored)}" is back the way it was.`,
            });
          } catch (err) {
            showToast({
              tone: "error",
              title: "Couldn't Undo",
              detail: err instanceof Error ? err.message : "Please try again.",
            });
          }
        },
      };
    },
    [showToast]
  );
}

/** A little longer than the popup, so pressing Undo at the last moment still works. */
const DELETE_DELAY_MS = UNDO_TOAST_MS + 500;

function sendDelete(taskId: string, keepalive = false) {
  return fetch(`/api/tasks/${taskId}`, { method: "DELETE", keepalive });
}

/**
 * Deleting with Undo: the task is hidden at once but only deleted once the
 * Undo popup has gone, so pressing Undo brings it back with its review history.
 * If the page is closed or left first, the delete is sent straight away.
 */
export function useDelayedTaskDelete({
  showToast,
  onDeleted,
}: {
  showToast: ShowToast;
  /** Called once the task is really deleted. */
  onDeleted: (taskId: string) => void;
}) {
  const timersRef = useRef(new Map<string, number>());
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const onDeletedRef = useRef(onDeleted);
  useEffect(() => {
    onDeletedRef.current = onDeleted;
  });

  const forget = useCallback((taskId: string) => {
    const timer = timersRef.current.get(taskId);
    if (timer !== undefined) window.clearTimeout(timer);
    timersRef.current.delete(taskId);
    setPendingIds((prev) => {
      if (!prev.has(taskId)) return prev;
      const next = new Set(prev);
      next.delete(taskId);
      return next;
    });
  }, []);

  const commit = useCallback(
    async (taskId: string) => {
      timersRef.current.delete(taskId);
      try {
        const response = await sendDelete(taskId);
        if (!response.ok) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || "Failed to delete task.");
        }
        onDeletedRef.current(taskId);
      } catch (err) {
        showToast({
          tone: "error",
          title: "Delete Failed",
          detail: `${err instanceof Error ? err.message : "Please try again."} The task is back on the list.`,
        });
      } finally {
        forget(taskId);
      }
    },
    [forget, showToast]
  );

  // Leaving the page or closing the tab: delete now instead of waiting.
  useEffect(() => {
    const timers = timersRef.current;
    function flush() {
      for (const [taskId, timer] of timers) {
        window.clearTimeout(timer);
        void sendDelete(taskId, true).catch(() => undefined);
      }
      timers.clear();
    }
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  /** Hides the task and shows the "Task Deleted" popup with Undo. */
  const scheduleDelete = useCallback(
    (task: TaskItem) => {
      if (timersRef.current.has(task.id)) return;
      setPendingIds((prev) => new Set(prev).add(task.id));
      timersRef.current.set(
        task.id,
        window.setTimeout(() => void commit(task.id), DELETE_DELAY_MS)
      );
      showToast({
        tone: "info",
        title: "Task Deleted",
        detail: `"${taskName(task)}" was removed.`,
        action: {
          label: "Undo",
          onClick: () => {
            if (!timersRef.current.has(task.id)) return;
            forget(task.id);
            showToast({
              tone: "info",
              title: "Task Restored",
              detail: `"${taskName(task)}" is back.`,
            });
          },
        },
      });
    },
    [commit, forget, showToast]
  );

  return { pendingIds, scheduleDelete };
}
