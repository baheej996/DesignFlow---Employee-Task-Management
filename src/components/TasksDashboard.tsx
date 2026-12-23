"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileDown,
  Inbox,
  Info,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import { AddTaskForm } from "./AddTaskForm";
import { EditTaskModal } from "./EditTaskModal";
import { ExportDailyReportModal } from "./ExportDailyReportModal";
import { TaskReviewModal } from "./TaskReviewModal";
import { UnassignedTasksPanel } from "./UnassignedTasksPanel";
import { DueSoonPanel } from "./DueSoonPanel";
import { LeadTasksPanel } from "./LeadTasksPanel";
import { useManagerInbox } from "./ManagerInbox";
import { ToastPopup, useToast } from "./ui/Toast";
import { useDelayedTaskDelete, useTaskUndo } from "./useTaskUndo";
import { formatDate } from "@/lib/format-date";
import { describeErpResults, mayAlreadyBeOnErp } from "@/lib/tasks/erp-results";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import {
  DesignerAvatar,
  DueDateBadge,
  ErpStatusBadge,
  ItemCountBadge,
  PriorityBadge,
  ReviewStatusBadge,
  WorkSourceBadge,
} from "./ui/Badges";
import {
  TASK_PRIORITIES,
  WORK_SOURCES,
  WORK_SOURCE_LABELS,
  getItemCount,
  getTaskText,
  getWorkSource,
  type Designer,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

interface TasksDashboardProps {
  teamName: string;
  /** Sign-in email of the lead viewing the page, for their daily lead task. */
  leadEmail: string;
  initialTasks: TaskItem[];
  initialDesigners: Designer[];
  initialLoadError?: string | null;
  /** First assigned_date included in initialTasks (YYYY-MM-DD); omitted = full history. */
  historyStartDate?: string | null;
}

function previousDay(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d - 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

export function TasksDashboard({
  teamName,
  leadEmail,
  initialTasks,
  initialDesigners,
  initialLoadError = null,
  historyStartDate = null,
}: TasksDashboardProps) {
  const router = useRouter();
  // Every loaded task, including ones waiting to be deleted; `tasks` below hides those.
  const [allTasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState<TaskItem[]>(initialTasks);
  // Earliest date currently loaded; null once the full history is loaded.
  const [loadedFrom, setLoadedFrom] = useState<string | null>(historyStartDate);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const designers = initialDesigners;

  if (initialTasks !== prevInitialTasks) {
    setPrevInitialTasks(initialTasks);
    if (loadedFrom === null && historyStartDate) {
      // Full history was loaded on demand: refresh the recent window from the
      // server and keep the older tasks we already have.
      const freshIds = new Set(initialTasks.map((t) => t.id));
      setTasks([
        ...initialTasks,
        ...allTasks.filter(
          (t) => t.assigned_date < historyStartDate && !freshIds.has(t.id)
        ),
      ]);
    } else {
      setTasks(initialTasks);
    }
  }

  async function loadFullHistory() {
    if (loadingHistory || loadedFrom === null) return;
    setLoadingHistory(true);
    try {
      const response = await fetch(
        `/api/tasks?to=${encodeURIComponent(previousDay(loadedFrom))}`
      );
      const payload = (await response.json()) as {
        tasks?: TaskItem[];
        error?: string;
      };
      if (!response.ok || !payload.tasks) {
        throw new Error(payload.error || "Failed to load older tasks.");
      }
      const older = payload.tasks;
      setTasks((prev) => {
        const ids = new Set(prev.map((t) => t.id));
        return [...prev, ...older.filter((t) => !ids.has(t.id))];
      });
      setLoadedFrom(null);
      showToast({
        tone: "info",
        title: "Full History Loaded",
        detail: `Loaded ${older.length} older task${older.length === 1 ? "" : "s"}.`,
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Couldn't Load Older Tasks",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setLoadingHistory(false);
    }
  }

  // Re-sync when restored from the browser's back/forward cache. Pages reused by Next.js
  // itself are refreshed by AppShell.
  useEffect(() => {
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) {
        router.refresh();
      }
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [router]);

  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "completed"
  >("all");
  const [designerFilter, setDesignerFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [workSourceFilter, setWorkSourceFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  /** Phones only: wider screens always show every filter. */
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(5);

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [reviewingTask, setReviewingTask] = useState<TaskItem | null>(null);
  const [erpProblemTask, setErpProblemTask] = useState<TaskItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});
  const { requests: erpRequests, setUnassignedCount } = useManagerInbox();
  const { toast, showToast, dismissToast } = useToast();
  const undoAction = useTaskUndo({
    showToast,
    onRestored: (restored) => {
      setTasks((prev) => prev.map((t) => (t.id === restored.id ? restored : t)));
      router.refresh();
    },
  });
  const { pendingIds: deletingIds, scheduleDelete } = useDelayedTaskDelete({
    showToast,
    onDeleted: (taskId) => {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      router.refresh();
    },
  });
  const tasks = useMemo(
    () =>
      deletingIds.size === 0 ? allTasks : allTasks.filter((t) => !deletingIds.has(t.id)),
    [allTasks, deletingIds]
  );

  // Unassigned tasks live in their own panel; the table and KPIs show assigned ones.
  const { assignedTasks, unassignedTasks } = useMemo(() => {
    const assigned: TaskItem[] = [];
    const unassigned: TaskItem[] = [];
    for (const task of tasks) {
      if (task.designer_id) assigned.push(task);
      else unassigned.push(task);
    }
    // Oldest first, so the longest-waiting tasks are at the top of the panel.
    unassigned.sort(
      (a, b) =>
        a.assigned_date.localeCompare(b.assigned_date) ||
        a.created_at.localeCompare(b.created_at)
    );
    return { assignedTasks: assigned, unassignedTasks: unassigned };
  }, [tasks]);

  const unassignedCount = unassignedTasks.length;
  useEffect(() => {
    setUnassignedCount(unassignedCount);
  }, [unassignedCount, setUnassignedCount]);

  const stats = useMemo(() => {
    let pending = 0;
    let completed = 0;

    for (const task of assignedTasks) {
      if (task.is_completed) completed += 1;
      else pending += 1;
    }

    return {
      total: assignedTasks.length,
      pending,
      completed,
    };
  }, [assignedTasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return assignedTasks.filter((task) => {
      if (statusFilter === "pending" && task.is_completed) return false;
      if (statusFilter === "completed" && !task.is_completed) return false;
      if (designerFilter !== "all" && task.designer_id !== designerFilter) {
        return false;
      }
      if (priorityFilter !== "all" && task.priority !== priorityFilter) {
        return false;
      }
      if (
        workSourceFilter !== "all" &&
        getWorkSource(task) !== workSourceFilter
      ) {
        return false;
      }
      if (dateFilter && task.assigned_date !== dateFilter) {
        return false;
      }
      if (query) {
        const matchesDesc =
          task.description.toLowerCase().includes(query) ||
          (task.title ?? "").toLowerCase().includes(query);
        const matchesDesigner = (task.designer?.name ?? "")
          .toLowerCase()
          .includes(query);
        const matchesDate = task.assigned_date.includes(query);
        if (!matchesDesc && !matchesDesigner && !matchesDate) return false;
      }
      return true;
    });
  }, [
    assignedTasks,
    statusFilter,
    designerFilter,
    priorityFilter,
    workSourceFilter,
    dateFilter,
    searchQuery,
  ]);

  const activeFilterCount =
    (dateFilter ? 1 : 0) +
    [designerFilter, priorityFilter, workSourceFilter].filter((v) => v !== "all").length;
  const phoneFilterClass = filtersOpen ? "" : "max-sm:hidden";

  const totalFiltered = filteredTasks.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedTasks = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredTasks.slice(start, start + pageSize);
  }, [filteredTasks, safePage, pageSize]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | "ellipsis"> = [1];
    if (safePage > 3) pages.push("ellipsis");
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let p = start; p <= end; p += 1) {
      pages.push(p);
    }
    if (safePage < totalPages - 2) pages.push("ellipsis");
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const rangeStart = totalFiltered === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, totalFiltered);

  function setTaskBusy(taskId: string, busy: boolean) {
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: busy }));
  }

  function handleTasksCreated(result: { tasks: TaskItem[] }) {
    const created = result.tasks;
    setTasks((prev) => {
      const byId = new Map(created.map((t) => [t.id, t]));
      const updated = prev.map((t) => byId.get(t.id) ?? t);
      const existingIds = new Set(prev.map((t) => t.id));
      return [...created.filter((t) => !existingIds.has(t.id)), ...updated];
    });
    router.refresh();

    const designerNames = [
      ...new Set(created.map((t) => t.designer?.name ?? "Unassigned")),
    ];
    const erpNote = describeErpResults(created);
    showToast({
      tone: erpNote?.problem ? "warning" : "success",
      title: created.length === 1 ? "Task Added" : `${created.length} Tasks Added`,
      detail: `Assigned to ${
        designerNames.length <= 3
          ? designerNames.join(", ")
          : `${designerNames.length} team members`
      }.${erpNote ? ` ${erpNote.text}` : ""}`,
    });
  }

  async function handleSendToErp(
    task: TaskItem,
    action: "send" | "send_again" | "already_there" = "send"
  ) {
    setErpProblemTask(null);
    setTaskBusy(task.id, true);
    try {
      const response = await fetch(`/api/tasks/${task.id}/erp-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json()) as {
        outcome?: { status: string; reason?: string };
        task?: TaskItem;
        error?: string;
      };
      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to send to the ERP.");
      }
      setTasks((prev) => prev.map((t) => (t.id === task.id ? data.task! : t)));
      const ok = data.task.external_sync_status === "synced";
      const unsure = mayAlreadyBeOnErp(data.task);
      const name = data.task.title || data.task.description;
      showToast({
        tone: ok ? "success" : unsure ? "warning" : "error",
        title: ok
          ? action === "already_there"
            ? "Marked as Already in ERP"
            : "Added to ERP"
          : unsure
            ? "Check ERP First"
            : "Not Added to ERP",
        detail: ok
          ? action === "already_there"
            ? `Nothing was sent for "${name}".`
            : `"${name}" is on the company ERP.`
          : data.task.external_sync_error || data.outcome?.reason || "Please try again.",
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Not Added to ERP",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTaskBusy(task.id, false);
    }
  }

  async function handleToggleComplete(task: TaskItem) {
    const nextCompleted = !task.is_completed;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === task.id ? { ...t, is_completed: nextCompleted } : t
      )
    );
    setTaskBusy(task.id, true);

    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isCompleted: nextCompleted }),
      });

      const data = (await response.json()) as {
        task?: TaskItem;
        error?: string;
      };

      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to update status.");
      }

      const updated = data.task;
      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? updated : t))
      );
      router.refresh();
      showToast({
        tone: "success",
        title: nextCompleted ? "Task Completed" : "Task Reopened",
        detail: `"${updated.title?.trim() || getTaskText(updated)}" is now ${
          nextCompleted ? "completed" : "pending"
        }.`,
        action: undoAction(task, updated),
      });
    } catch (err) {
      // Revert optimistic update
      setTasks((prev) =>
        prev.map((t) =>
          t.id === task.id ? { ...t, is_completed: task.is_completed } : t
        )
      );
      showToast({
        tone: "error",
        title: "Could Not Update Completion Status",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTaskBusy(task.id, false);
    }
  }

  /** Assigns, reassigns or ("" designer) unassigns a task. */
  async function handleQuickReassign(task: TaskItem, newDesignerId: string) {
    if (newDesignerId === (task.designer_id ?? "")) return;
    const wasUnassigned = !task.designer_id;
    setTaskBusy(task.id, true);

    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designerId: newDesignerId || null }),
      });

      const data = (await response.json()) as {
        task?: TaskItem;
        error?: string;
      };

      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to reassign team member.");
      }

      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? data.task! : t))
      );
      router.refresh();
      const designerName = data.task.designer?.name ?? "selected team member";
      const action = undoAction(task, data.task);
      const erpNote =
        wasUnassigned && data.task.designer_id ? describeErpResults([data.task]) : null;
      if (erpNote) {
        showToast({
          tone: erpNote.problem ? "warning" : "success",
          title: "Task Assigned",
          detail: `Assigned to ${designerName}. ${erpNote.text}`,
          action,
        });
        return;
      }
      showToast(
        !data.task.designer_id
          ? {
              tone: "info",
              title: "Task Unassigned",
              detail: "Moved to the Unassigned Tasks panel.",
              action,
            }
          : wasUnassigned
            ? {
                tone: "success",
                title: "Task Assigned",
                detail: `Assigned to ${designerName}.`,
                action,
              }
            : {
                tone: "success",
                title: "Team Member Updated",
                detail: `Reassigned to ${designerName} (dashboard only).`,
                action,
              }
      );
    } catch (err) {
      showToast({
        tone: "error",
        title: "Reassignment Failed",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTaskBusy(task.id, false);
    }
  }

  /** After the confirm question: hides the task, and deletes it once Undo has gone. */
  function handleDeleteTask(taskId: string) {
    setConfirmDeleteId(null);
    const task = allTasks.find((t) => t.id === taskId);
    if (task) scheduleDelete(task);
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Actions */}
      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-stretch lg:flex-row lg:items-center">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {teamName} Tasks
          </h1>
          <p className="hidden sm:block text-sm text-slate-500 mt-0.5">
            Assign daily work, track completion, and manage reviews.
          </p>
        </div>

        {/* Phones show icons only; ERP and Unassigned are in the bottom bar there. */}
        <div className="flex shrink-0 items-center gap-2 sm:flex-wrap sm:gap-2.5 sm:self-start lg:self-auto">
          <PageButton
            href="/erp-requests"
            icon={ClipboardCheck}
            label="ERP Requests"
            count={erpRequests.length}
          />
          <PageButton
            href="/unassigned"
            icon={Inbox}
            label="Unassigned Tasks"
            count={unassignedTasks.length}
          />
          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            aria-label="Export PDF"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white sm:h-auto sm:w-auto sm:px-3.5 sm:py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors cursor-pointer"
          >
            <FileDown className="h-4 w-4 text-slate-500" />
            <span className="hidden sm:inline">Export PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            aria-label="Add New Task"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 sm:h-auto sm:w-auto sm:px-4 sm:py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 transition-colors cursor-pointer"
          >
            <Plus className="h-5 w-5 sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Add New Task</span>
          </button>
        </div>
      </div>

      {/* Database Load Error Banner */}
      {initialLoadError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-xs sm:text-sm">
              Failed to load saved tasks from Supabase
            </p>
            <p className="text-xs opacity-90 mt-0.5">{initialLoadError}</p>
          </div>
        </div>
      ) : null}

      <ToastPopup toast={toast} onDismiss={dismissToast} />

      <LeadTasksPanel
        teamName={teamName}
        leadEmail={leadEmail}
        designers={designers}
        tasks={tasks}
        onTasksCreated={handleTasksCreated}
        onError={(message) =>
          showToast({ tone: "error", title: "Couldn't Add Lead Task", detail: message })
        }
      />

      {/* Two columns on wide screens: tasks on the left, unassigned panel on the right */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] items-start">
      <div className="min-w-0 flex flex-col gap-6">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter("all");
            setCurrentPage(1);
          }}
          className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
            statusFilter === "all"
              ? "border-indigo-300 bg-indigo-50/40"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <p className="text-xs font-medium text-slate-500">Total Tasks</p>
          <p className="mt-1 text-2xl font-semibold text-slate-900">
            {stats.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("pending");
            setCurrentPage(1);
          }}
          className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
            statusFilter === "pending"
              ? "border-amber-300 bg-amber-50/50"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <p className="text-xs font-medium text-slate-500">Pending</p>
          <p className="mt-1 text-2xl font-semibold text-amber-700">
            {stats.pending}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter("completed");
            setCurrentPage(1);
          }}
          className={`text-left rounded-xl border p-4 transition-colors cursor-pointer ${
            statusFilter === "completed"
              ? "border-emerald-300 bg-emerald-50/50"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <p className="text-xs font-medium text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-700">
            {stats.completed}
          </p>
        </button>
      </div>

      {/* Phones: deadlines right under the totals; the side panels are hidden there. */}
      <DueSoonPanel
        compact
        className="md:hidden"
        tasks={tasks}
        busyTaskIds={busyTaskIds}
        onToggleComplete={handleToggleComplete}
        onOpenTask={setReviewingTask}
      />

      {loadedFrom ? (
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
            dateFilter && dateFilter < loadedFrom
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : // On phones this sits below the task list unless it needs attention.
                "border-slate-200 bg-white text-slate-600 max-sm:order-last"
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0" />
            {dateFilter && dateFilter < loadedFrom
              ? `The date you picked is before ${formatDate(loadedFrom)}. Load older tasks to see it.`
              : `Showing tasks from ${formatDate(loadedFrom)} onward.`}
          </span>
          <button
            type="button"
            disabled={loadingHistory}
            onClick={loadFullHistory}
            className="self-start sm:self-auto rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            {loadingHistory ? "Loading..." : "Load older tasks"}
          </button>
        </div>
      ) : null}

      {/* Filters & Task Table */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5 sm:gap-3">
          <div className="grid grid-cols-3 sm:inline-flex rounded-lg bg-slate-100 p-1 w-full sm:w-auto">
            {(["all", "pending", "completed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize text-center transition-colors cursor-pointer ${
                  statusFilter === tab
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="col-span-2 flex items-center gap-2 sm:contents">
              <div className="relative flex-1 min-w-0 sm:flex-none">
                <Search className="h-4 w-4 text-slate-400 absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search work or name..."
                  className="w-full sm:w-52 rounded-lg border border-slate-300 bg-white pl-8 sm:pl-9 pr-2.5 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <button
                type="button"
                aria-expanded={filtersOpen}
                aria-label={
                  activeFilterCount > 0 ? `Filters: ${activeFilterCount} active` : "Filters"
                }
                onClick={() => setFiltersOpen((open) => !open)}
                className={`sm:hidden inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2.5 text-xs font-medium cursor-pointer ${
                  filtersOpen || activeFilterCount > 0
                    ? "border-indigo-300 bg-indigo-50 text-indigo-700"
                    : "border-slate-300 bg-white text-slate-700"
                }`}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filters
                {activeFilterCount > 0 ? (
                  <span className="inline-flex min-w-4 justify-center rounded-full bg-indigo-600 px-1 text-[10px] font-semibold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
              </button>
            </div>

              <div className={`flex items-center gap-1 min-w-0 sm:shrink-0 ${phoneFilterClass}`}>
                <input
                  type="date"
                  aria-label="Filter by assignment date"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="min-w-0 flex-1 sm:flex-none sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                {dateFilter ? (
                  <button
                    type="button"
                    aria-label="Clear date filter"
                    onClick={() => {
                      setDateFilter("");
                      setCurrentPage(1);
                    }}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

            <select
              aria-label="Filter by team member"
              value={designerFilter}
              onChange={(e) => {
                setDesignerFilter(e.target.value);
                setCurrentPage(1);
              }}
              className={`w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none truncate ${phoneFilterClass}`}
            >
              <option value="all">All Team Members</option>
              {designers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value);
                setCurrentPage(1);
              }}
              className={`w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none truncate ${phoneFilterClass}`}
            >
              <option value="all">All Categories</option>
              {TASK_PRIORITIES.map((p: TaskPriority) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by work type"
              value={workSourceFilter}
              onChange={(e) => {
                setWorkSourceFilter(e.target.value);
                setCurrentPage(1);
              }}
              className={`w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-2.5 sm:py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none truncate ${phoneFilterClass}`}
            >
              <option value="all">In-house &amp; Outsource</option>
              {WORK_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {WORK_SOURCE_LABELS[s]}
                </option>
              ))}
            </select>

            {filtersOpen && activeFilterCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setDateFilter("");
                  setDesignerFilter("all");
                  setPriorityFilter("all");
                  setWorkSourceFilter("all");
                  setCurrentPage(1);
                }}
                className="sm:hidden col-span-2 py-2 text-xs font-medium text-indigo-700 cursor-pointer"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="mx-auto h-11 w-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <ClipboardList className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              {assignedTasks.length === 0
                ? "No tasks assigned yet"
                : "No tasks match your filters"}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {assignedTasks.length === 0
                ? "Click Add New Task to create your team's first task."
                : "Try clearing the search query or switching status tabs."}
            </p>
            {assignedTasks.length === 0 ? (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add New Task
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pl-5 pr-3 w-12">Done</th>
                    <th className="py-3 px-3 w-32">Date</th>
                    <th className="py-3 px-3 w-52">Team Member</th>
                    <th className="py-3 px-3">Work Description</th>
                    <th className="py-3 px-3 w-32">Category</th>
                    <th className="py-3 pl-3 pr-5 text-right w-32">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedTasks.map((task) => {
                    const isBusy = Boolean(busyTaskIds[task.id]);
                    const isDeleting = confirmDeleteId === task.id;
                    const designerName =
                      task.designer?.name ?? "Unknown Member";

                    return (
                      <tr
                        key={task.id}
                        className={`transition-colors ${
                          task.is_completed
                            ? "bg-emerald-50/35 hover:bg-emerald-50/60"
                            : "bg-white hover:bg-slate-50/70"
                        }`}
                      >
                        <td className="py-3.5 pl-5 pr-3 align-top">
                          <input
                            type="checkbox"
                            aria-label={`Mark "${getTaskText(task)}" as ${
                              task.is_completed ? "pending" : "completed"
                            }`}
                            checked={task.is_completed}
                            disabled={isBusy}
                            onChange={() => handleToggleComplete(task)}
                            className="mt-0.5 h-4.5 w-4.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                        </td>

                        <td className="py-3.5 px-3 align-top whitespace-nowrap text-xs font-medium text-slate-600">
                          {formatDate(task.assigned_date)}
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="flex items-center gap-2">
                            <DesignerAvatar
                              name={designerName}
                              color={task.designer?.color_token ?? "indigo"}
                            />
                            <select
                              aria-label={"Change team member for task"}
                              value={task.designer_id ?? ""}
                              disabled={isBusy}
                              onChange={(e) =>
                                handleQuickReassign(task, e.target.value)
                              }
                              className="max-w-[145px] truncate rounded-md border border-transparent bg-transparent py-1 px-1.5 text-xs font-medium text-slate-800 hover:border-slate-300 hover:bg-white focus:border-indigo-500 focus:bg-white focus:outline-none cursor-pointer"
                            >
                              <option value="">Unassign</option>
                              {designers
                                .filter(
                                  (d) => d.is_active || d.id === task.designer_id
                                )
                                .map((d) => (
                                  <option key={d.id} value={d.id}>
                                    {d.name}
                                  </option>
                                ))}
                            </select>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top">
                          <div className="flex items-start gap-2">
                            <button
                              type="button"
                              onClick={() => setReviewingTask(task)}
                              title="Open task details & review history"
                              className={`text-left leading-relaxed hover:text-indigo-700 hover:underline underline-offset-2 cursor-pointer ${
                                task.is_completed
                                  ? "text-slate-600"
                                  : "text-slate-800"
                              }`}
                            >
                              {task.title ? (
                                <span className="block font-semibold text-slate-900">
                                  {task.title}
                                </span>
                              ) : null}
                              {task.description}
                            </button>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                task.is_completed
                                  ? "bg-emerald-100/80 text-emerald-800"
                                  : "bg-amber-100/70 text-amber-800"
                              }`}
                            >
                              {task.is_completed ? "Completed" : "Pending"}
                            </span>
                            <DueDateBadge task={task} />
                            <WorkSourceBadge source={getWorkSource(task)} />
                            <ItemCountBadge count={getItemCount(task)} />
                            <ErpStatusBadge
                              task={task}
                              busy={isBusy}
                              onSend={() =>
                            task.external_sync_status === "failed"
                              ? setErpProblemTask(task)
                              : handleSendToErp(task)
                          }
                            />
                            {task.review_status ? (
                              <>
                                <ReviewStatusBadge status={task.review_status} />
                                {(task.review_count ?? 0) > 0 ? (
                                  <span className="text-[10px] text-slate-500">
                                    {task.review_count} review
                                    {task.review_count === 1 ? "" : "s"} ·{" "}
                                    {task.revision_count ?? 0} revision
                                    {task.revision_count === 1 ? "" : "s"}
                                  </span>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <PriorityBadge priority={task.priority} />
                        </td>

                        <td className="py-3.5 pl-3 pr-5 align-top text-right whitespace-nowrap">
                          {isDeleting ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteTask(task.id)}
                                className="rounded bg-rose-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-rose-700 cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setReviewingTask(task)}
                                title="Review & history"
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 transition-colors cursor-pointer"
                              >
                                <ClipboardCheck className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingTask(task)}
                                title="Edit task"
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 transition-colors cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(task.id)}
                                title="Delete task"
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout */}
            <div className="md:hidden divide-y divide-slate-200">
              {paginatedTasks.map((task) => {
                const isBusy = Boolean(busyTaskIds[task.id]);
                const isDeleting = confirmDeleteId === task.id;
                const designerName = task.designer?.name ?? "Unknown Member";

                return (
                  <div
                    key={task.id}
                    className={`p-4 space-y-2.5 ${
                      task.is_completed ? "bg-emerald-50/35" : "bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={task.is_completed}
                          disabled={isBusy}
                          onChange={() => handleToggleComplete(task)}
                          className="mt-0.5 h-4.5 w-4.5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span
                          className={`text-sm leading-snug break-words ${
                            task.is_completed
                              ? "text-slate-600"
                              : "text-slate-900 font-medium"
                          }`}
                        >
                          {task.title ? (
                            <span className="block font-semibold text-slate-900">
                              {task.title}
                            </span>
                          ) : null}
                          {task.description}
                          {getItemCount(task) > 1 ? (
                            <span className="ml-1.5 align-middle">
                              <ItemCountBadge count={getItemCount(task)} />
                            </span>
                          ) : null}
                        </span>
                      </label>

                      <PriorityBadge priority={task.priority} />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <DesignerAvatar
                          name={designerName}
                          color={task.designer?.color_token ?? "indigo"}
                        />
                        <select
                          aria-label="Reassign team member"
                          value={task.designer_id ?? ""}
                          disabled={isBusy}
                          onChange={(e) =>
                            handleQuickReassign(task, e.target.value)
                          }
                          className="max-w-[165px] truncate rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="">Unassign</option>
                          {designers
                            .filter(
                              (d) => d.is_active || d.id === task.designer_id
                            )
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                        </select>
                      </div>

                      <span className="shrink-0 whitespace-nowrap text-slate-500 font-medium">
                        {formatDate(task.assigned_date)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium ${
                            task.is_completed
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {task.is_completed ? "Completed" : "Pending"}
                        </span>
                        <DueDateBadge task={task} />
                        <WorkSourceBadge source={getWorkSource(task)} />
                        <ErpStatusBadge
                          task={task}
                          busy={isBusy}
                          onSend={() =>
                            task.external_sync_status === "failed"
                              ? setErpProblemTask(task)
                              : handleSendToErp(task)
                          }
                        />
                        {task.review_status ? (
                          <ReviewStatusBadge status={task.review_status} />
                        ) : null}
                      </div>

                      {isDeleting ? (
                        <div className="flex items-center gap-1.5 ml-auto shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeleteTask(task.id)}
                            className="rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-700 cursor-pointer"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-0.5 ml-auto shrink-0">
                          <button
                            type="button"
                            onClick={() => setReviewingTask(task)}
                            aria-label="Review & history"
                            title="Review & history"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 cursor-pointer"
                          >
                            <ClipboardCheck className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingTask(task)}
                            aria-label="Edit task"
                            title="Edit task"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(task.id)}
                            aria-label="Delete task"
                            title="Delete task"
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center justify-between sm:justify-start gap-3 text-xs text-slate-600">
                <span>
                  Showing{" "}
                  <span className="font-semibold text-slate-900">
                    {rangeStart}–{rangeEnd}
                  </span>{" "}
                  of{" "}
                  <span className="font-semibold text-slate-900">
                    {totalFiltered}
                  </span>{" "}
                  task{totalFiltered === 1 ? "" : "s"}
                </span>

                <label className="inline-flex items-center gap-1.5">
                  <span className="text-slate-500">Per page:</span>
                  <select
                    aria-label="Tasks per page"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={5}>5</option>
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Prev</span>
                </button>

                <div className="flex items-center gap-1 overflow-x-auto">
                  {pageNumbers.map((item, idx) =>
                    item === "ellipsis" ? (
                      <span
                        key={`ellipsis-${idx}`}
                        className="px-1.5 text-xs text-slate-400 select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCurrentPage(item)}
                        aria-current={item === safePage ? "page" : undefined}
                        className={`min-w-[30px] h-[30px] rounded-lg px-2 text-xs font-medium transition-colors cursor-pointer ${
                          item === safePage
                            ? "bg-indigo-600 text-white shadow-xs"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      </div>

      <aside
        className={`max-md:hidden flex flex-col gap-4 xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] ${
          unassignedTasks.length > 0 ? "order-first xl:order-none" : ""
        }`}
      >
        <UnassignedTasksPanel
          tasks={unassignedTasks}
          designers={designers}
          busyTaskIds={busyTaskIds}
          onAssign={handleQuickReassign}
          onAddTask={() => setIsAddModalOpen(true)}
          onEditTask={setEditingTask}
          confirmDeleteId={confirmDeleteId}
          onConfirmDelete={setConfirmDeleteId}
          onDeleteTask={handleDeleteTask}
          formatDate={formatDate}
        />
        <DueSoonPanel
          tasks={tasks}
          busyTaskIds={busyTaskIds}
          onToggleComplete={handleToggleComplete}
          onOpenTask={setReviewingTask}
        />
      </aside>
      </div>

      {isAddModalOpen ? (
        <AddTaskForm
          designers={designers}
          onClose={() => setIsAddModalOpen(false)}
          onTasksCreated={(result) => {
            setIsAddModalOpen(false);
            handleTasksCreated(result);
          }}
        />
      ) : null}

      {isExportModalOpen ? (
        <ExportDailyReportModal
          tasks={tasks}
          loadedFrom={loadedFrom}
          designers={designers}
          onClose={() => setIsExportModalOpen(false)}
          onExported={({ periodLabel, designerName, exportedCount, filename }) => {
            setIsExportModalOpen(false);
            showToast({
              tone: "success",
              title: "Work Report Exported",
              detail: `Downloaded ${filename} with ${exportedCount} completed task${
                exportedCount === 1 ? "" : "s"
              }${designerName ? ` by ${designerName}` : ""} for ${periodLabel}.`,
            });
          }}
          onError={(msg) =>
            showToast({
              tone: "error",
              title: "PDF Export Failed",
              detail: msg,
            })
          }
        />
      ) : null}

      {reviewingTask ? (
        <TaskReviewModal
          task={reviewingTask}
          onClose={() => setReviewingTask(null)}
          onTaskUpdated={(updated, message, title = "Review Recorded") => {
            setTasks((prev) =>
              prev.map((t) => (t.id === updated.id ? updated : t))
            );
            setReviewingTask(updated);
            router.refresh();
            showToast({
              tone: "success",
              title,
              detail: message,
            });
          }}
        />
      ) : null}

      {erpProblemTask ? (
        <ConfirmDialog
          title={
            mayAlreadyBeOnErp(erpProblemTask)
              ? "Is this task already in the ERP?"
              : "This task was not added to the ERP"
          }
          confirmLabel={
            mayAlreadyBeOnErp(erpProblemTask) ? "It's not there, send again" : "Try again"
          }
          otherChoice={{
            label: "Already in ERP",
            onClick: () => handleSendToErp(erpProblemTask, "already_there"),
          }}
          busy={false}
          onConfirm={() =>
            handleSendToErp(
              erpProblemTask,
              mayAlreadyBeOnErp(erpProblemTask) ? "send_again" : "send"
            )
          }
          onCancel={() => setErpProblemTask(null)}
        >
          <p className="font-medium text-slate-900 break-words">
            {erpProblemTask.title || erpProblemTask.description}
          </p>
          <p className="break-words">{erpProblemTask.external_sync_error}</p>
          <p>
            {mayAlreadyBeOnErp(erpProblemTask)
              ? "Search for it in the ERP before you choose. Sending it again when it is already there creates a second copy."
              : "If you added it to the ERP yourself, choose Already in ERP and it won't be sent."}
          </p>
        </ConfirmDialog>
      ) : null}

      {editingTask ? (
        <EditTaskModal
          task={editingTask}
          designers={designers}
          onClose={() => setEditingTask(null)}
          onSave={(updated) => {
            const before = editingTask;
            setTasks((prev) =>
              prev.map((t) => (t.id === updated.id ? updated : t))
            );
            setEditingTask(null);
            router.refresh();
            showToast({
              tone: "success",
              title: "Task Updated",
              detail: "Task details updated on your dashboard.",
              action: undoAction(before, updated),
            });
          }}
          onError={(msg) =>
            showToast({
              tone: "error",
              title: "Could Not Update Task",
              detail: msg,
            })
          }
        />
      ) : null}
    </div>
  );
}

/** Header button that opens another page, with how many items wait there. */
function PageButton({
  href,
  icon: Icon,
  label,
  count,
}: {
  href: string;
  icon: typeof Inbox;
  label: string;
  count: number;
}) {
  return (
    <Link
      href={href}
      aria-label={count > 0 ? `${label}: ${count}` : label}
      className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors"
    >
      <Icon className="h-4 w-4 text-slate-500" />
      <span>{label}</span>
      {count > 0 ? (
        <span className="inline-flex min-w-5 justify-center rounded-full bg-amber-100 px-1.5 text-xs font-semibold text-amber-800">
          {count}
        </span>
      ) : null}
    </Link>
  );
}
