"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AddTaskForm } from "./AddTaskForm";
import { EditTaskModal } from "./EditTaskModal";
import { useManagerInbox } from "./ManagerInbox";
import { UnassignedTasksPanel } from "./UnassignedTasksPanel";
import { PageHeader } from "./ui/PageHeader";
import { ToastPopup, useToast, type ToastAction } from "./ui/Toast";
import { useDelayedTaskDelete, useTaskUndo } from "./useTaskUndo";
import { formatDate } from "@/lib/format-date";
import { describeErpResults } from "@/lib/tasks/erp-results";
import type { Designer, TaskItem } from "@/lib/types";

/** Dedicated page for tasks without a designer: add, edit, delete and assign. */
export function UnassignedTasksView({
  initialTasks,
  designers,
  loadError,
}: {
  initialTasks: TaskItem[];
  designers: Designer[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [tasks, setTasks] = useState(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState(initialTasks);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const { toast, showToast, dismissToast } = useToast();
  const { setUnassignedCount } = useManagerInbox();
  const hasMountedRef = useRef(false);
  const undoAction = useTaskUndo({ showToast, onRestored: replaceTask });
  const { pendingIds: deletingIds, scheduleDelete } = useDelayedTaskDelete({
    showToast,
    onDeleted: (taskId) => {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      router.refresh();
    },
  });

  if (initialTasks !== prevInitialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }

  // Re-sync when Next.js restores this page from its cache.
  useEffect(() => {
    if (hasMountedRef.current) router.refresh();
    else hasMountedRef.current = true;
  }, [router]);

  // Oldest first, as on the dashboard; a task leaves once it has a designer.
  const unassigned = tasks
    .filter((t) => !t.designer_id && !deletingIds.has(t.id))
    .sort(
      (a, b) =>
        a.assigned_date.localeCompare(b.assigned_date) ||
        a.created_at.localeCompare(b.created_at)
    );

  const unassignedCount = unassigned.length;
  useEffect(() => {
    setUnassignedCount(unassignedCount);
  }, [unassignedCount, setUnassignedCount]);

  function setBusy(taskId: string, busy: boolean) {
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: busy }));
  }

  function replaceTask(updated: TaskItem) {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    router.refresh();
  }

  function showAssigned(task: TaskItem, action?: ToastAction) {
    const erpNote = describeErpResults([task]);
    showToast({
      tone: erpNote?.problem ? "warning" : "success",
      title: "Task Assigned",
      detail: `Assigned to ${task.designer?.name ?? "the team member"}.${
        erpNote ? ` ${erpNote.text}` : ""
      }`,
      action,
    });
  }

  async function handleAssign(task: TaskItem, designerId: string) {
    setBusy(task.id, true);
    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designerId }),
      });
      const data = (await response.json()) as { task?: TaskItem; error?: string };
      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to assign the task.");
      }
      replaceTask(data.task);
      showAssigned(data.task, undoAction(task, data.task));
    } catch (err) {
      showToast({
        tone: "error",
        title: "Assignment Failed",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setBusy(task.id, false);
    }
  }

  /** After the confirm question: hides the task, and deletes it once Undo has gone. */
  function handleDelete(taskId: string) {
    setConfirmDeleteId(null);
    const task = tasks.find((t) => t.id === taskId);
    if (task) scheduleDelete(task);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Unassigned Tasks"
        description="Tasks waiting for a team member. Choose one to assign each task."
        error={loadError}
      />
      <ToastPopup toast={toast} onDismiss={dismissToast} />
      <UnassignedTasksPanel
        tasks={unassigned}
        designers={designers}
        busyTaskIds={busyTaskIds}
        onAssign={handleAssign}
        onAddTask={() => setIsAddOpen(true)}
        onEditTask={setEditingTask}
        confirmDeleteId={confirmDeleteId}
        onConfirmDelete={setConfirmDeleteId}
        onDeleteTask={handleDelete}
        formatDate={formatDate}
      />

      {isAddOpen ? (
        <AddTaskForm
          designers={designers}
          onClose={() => setIsAddOpen(false)}
          onTasksCreated={({ tasks: created }) => {
            setIsAddOpen(false);
            const ids = new Set(created.map((t) => t.id));
            setTasks((prev) => [...created, ...prev.filter((t) => !ids.has(t.id))]);
            router.refresh();
            const erpNote = describeErpResults(created);
            const assigned = created.filter((t) => t.designer_id).length;
            showToast({
              tone: erpNote?.problem ? "warning" : "success",
              title: created.length === 1 ? "Task Added" : `${created.length} Tasks Added`,
              detail: `${
                assigned === 0
                  ? "Waiting for a team member."
                  : `${assigned} already assigned; see the dashboard.`
              }${erpNote ? ` ${erpNote.text}` : ""}`,
            });
          }}
        />
      ) : null}

      {editingTask ? (
        <EditTaskModal
          task={editingTask}
          designers={designers}
          onClose={() => setEditingTask(null)}
          onSave={(updated) => {
            const action = undoAction(editingTask, updated);
            setEditingTask(null);
            replaceTask(updated);
            if (updated.designer_id) showAssigned(updated, action);
            else {
              showToast({
                tone: "success",
                title: "Task Updated",
                detail: "Your changes were saved.",
                action,
              });
            }
          }}
          onError={(msg) =>
            showToast({ tone: "error", title: "Could Not Update Task", detail: msg })
          }
        />
      ) : null}
    </div>
  );
}
