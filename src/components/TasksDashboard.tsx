"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileDown,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { AddTaskForm } from "./AddTaskForm";
import { EditTaskModal } from "./EditTaskModal";
import { ExportDailyReportModal } from "./ExportDailyReportModal";
import { TaskReviewModal } from "./TaskReviewModal";
import {
  DesignerAvatar,
  ItemCountBadge,
  PriorityBadge,
  ReviewStatusBadge,
  SyncStatusBadge,
} from "./ui/Badges";
import {
  TASK_PRIORITIES,
  getItemCount,
  type Designer,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

interface ToastNotification {
  id: string;
  tone: "success" | "warning" | "error" | "info";
  title: string;
  detail: string;
  retryTaskId?: string;
}

interface TasksDashboardProps {
  initialTasks: TaskItem[];
  initialDesigners: Designer[];
  initialLoadError?: string | null;
  integrationEnabled: boolean;
}

function formatDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function TasksDashboard({
  initialTasks,
  initialDesigners,
  initialLoadError = null,
  integrationEnabled,
}: TasksDashboardProps) {
  const router = useRouter();
  const [tasks, setTasks] = useState<TaskItem[]>(initialTasks);
  const [prevInitialTasks, setPrevInitialTasks] = useState<TaskItem[]>(initialTasks);
  const designers = initialDesigners;
  const hasMountedRef = useRef(false);

  if (initialTasks !== prevInitialTasks) {
    setPrevInitialTasks(initialTasks);
    setTasks(initialTasks);
  }

  // Re-sync when restored from Next.js <Activity> cache or browser bfcache
  useEffect(() => {
    if (hasMountedRef.current) {
      router.refresh();
    } else {
      hasMountedRef.current = true;
    }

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
  const [dateFilter, setDateFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(5);

  const [isAddModalOpen, setIsAddModalOpen] = useState<boolean>(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState<boolean>(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [reviewingTask, setReviewingTask] = useState<TaskItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTaskIds, setBusyTaskIds] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<ToastNotification | null>(null);

  const stats = useMemo(() => {
    let pending = 0;
    let completed = 0;
    let syncFailed = 0;

    for (const task of tasks) {
      if (task.is_completed) completed += 1;
      else pending += 1;
      if (task.external_sync_status === "failed") syncFailed += 1;
    }

    return {
      total: tasks.length,
      pending,
      completed,
      syncFailed,
    };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter === "pending" && task.is_completed) return false;
      if (statusFilter === "completed" && !task.is_completed) return false;
      if (designerFilter !== "all" && task.designer_id !== designerFilter) {
        return false;
      }
      if (priorityFilter !== "all" && task.priority !== priorityFilter) {
        return false;
      }
      if (dateFilter && task.assigned_date !== dateFilter) {
        return false;
      }
      if (query) {
        const matchesDesc = task.description.toLowerCase().includes(query);
        const matchesDesigner = (task.designer?.name ?? "")
          .toLowerCase()
          .includes(query);
        const matchesDate = task.assigned_date.includes(query);
        if (!matchesDesc && !matchesDesigner && !matchesDate) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, designerFilter, priorityFilter, dateFilter, searchQuery]);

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

  function showToast(next: Omit<ToastNotification, "id">) {
    setToast({ ...next, id: crypto.randomUUID() });
  }

  function setTaskBusy(taskId: string, busy: boolean) {
    setBusyTaskIds((prev) => ({ ...prev, [taskId]: busy }));
  }

  function handleTaskCreated(result: {
    task: TaskItem;
    integrationResult: {
      status: "synced" | "failed" | "not_configured" | "already_synced";
      message: string;
    };
  }) {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === result.task.id);
      if (exists) {
        return prev.map((t) => (t.id === result.task.id ? result.task : t));
      }
      return [result.task, ...prev];
    });
    router.refresh();

    const { status, message } = result.integrationResult;

    if (status === "synced" || status === "already_synced") {
      showToast({
        tone: "success",
        title: "Task Added & Synced to Company Website",
        detail: message,
      });
    } else if (status === "not_configured") {
      showToast({
        tone: "info",
        title: "Task Added to Dashboard",
        detail: message,
      });
    } else {
      showToast({
        tone: "warning",
        title: "Task Saved Locally — Company Website Sync Failed",
        detail: message,
        retryTaskId: result.task.id,
      });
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

      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? data.task! : t))
      );
      router.refresh();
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

  async function handleQuickReassign(task: TaskItem, newDesignerId: string) {
    if (newDesignerId === task.designer_id) return;
    setTaskBusy(task.id, true);

    try {
      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ designerId: newDesignerId }),
      });

      const data = (await response.json()) as {
        task?: TaskItem;
        error?: string;
      };

      if (!response.ok || !data.task) {
        throw new Error(data.error || "Failed to reassign designer.");
      }

      setTasks((prev) =>
        prev.map((t) => (t.id === task.id ? data.task! : t))
      );
      router.refresh();
      showToast({
        tone: "success",
        title: "Designer Updated",
        detail: `Reassigned to ${data.task.designer?.name ?? "selected designer"} (dashboard only).`,
      });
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

  async function handleDeleteTask(taskId: string) {
    setTaskBusy(taskId, true);
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        throw new Error(data.error || "Failed to delete task.");
      }

      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      setConfirmDeleteId(null);
      router.refresh();
      showToast({
        tone: "info",
        title: "Task Deleted",
        detail: "Removed from your dashboard. Existing company website tasks were not touched.",
      });
    } catch (err) {
      showToast({
        tone: "error",
        title: "Delete Failed",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTaskBusy(taskId, false);
    }
  }

  async function handleRetrySync(taskId: string) {
    setTaskBusy(taskId, true);
    try {
      const response = await fetch("/api/integrations/company-site/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId }),
      });

      const data = (await response.json()) as {
        task?: TaskItem;
        integrationResult?: {
          status: "synced" | "failed" | "not_configured" | "already_synced";
          message: string;
        };
        error?: string;
      };

      if (!response.ok || !data.integrationResult) {
        throw new Error(data.error || "Retry failed.");
      }

      if (data.task) {
        setTasks((prev) =>
          prev.map((t) => (t.id === taskId ? data.task! : t))
        );
        router.refresh();
      }

      const { status, message } = data.integrationResult;
      if (status === "synced" || status === "already_synced") {
        showToast({
          tone: "success",
          title: "Company Website Sync Succeeded",
          detail: message,
        });
      } else {
        showToast({
          tone: status === "not_configured" ? "info" : "warning",
          title:
            status === "not_configured"
              ? "Integration Not Configured"
              : "Retry Failed",
          detail: message,
          retryTaskId: status === "failed" ? taskId : undefined,
        });
      }
    } catch (err) {
      showToast({
        tone: "error",
        title: "Sync Retry Failed",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
    } finally {
      setTaskBusy(taskId, false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Title & Integration Status Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Design Team Tasks
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Assign daily work, track completion, and sync newly created tasks to
            your existing company website.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <Link
            href="/integrations"
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition-colors ${
              integrationEnabled
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                integrationEnabled ? "bg-emerald-500" : "bg-slate-400"
              }`}
            />
            <span>
              {integrationEnabled
                ? "Company Site Sync: Active (Create-Only)"
                : "Company Site Sync: Configure →"}
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setIsExportModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-colors cursor-pointer"
          >
            <FileDown className="h-4 w-4 text-slate-500" />
            <span>Export PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add New Task</span>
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

      {/* Toast Notification Banner */}
      {toast ? (
        <div
          role="status"
          className={`flex items-start justify-between gap-4 rounded-xl border px-4 py-3 text-sm shadow-xs ${
            toast.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : toast.tone === "warning"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : toast.tone === "error"
              ? "border-rose-200 bg-rose-50 text-rose-900"
              : "border-sky-200 bg-sky-50 text-sky-900"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {toast.tone === "success" ? (
              <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
            ) : toast.tone === "warning" || toast.tone === "error" ? (
              <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
            ) : (
              <Info className="h-4.5 w-4.5 text-sky-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="font-semibold text-xs sm:text-sm">{toast.title}</p>
              <p className="text-xs opacity-90 mt-0.5">{toast.detail}</p>
              {toast.retryTaskId ? (
                <button
                  type="button"
                  onClick={() => handleRetrySync(toast.retryTaskId!)}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-white/80 border border-amber-300 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-white cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Retry External Creation
                </button>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setToast(null)}
            className="rounded-md p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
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

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            External Sync Alerts
          </p>
          <p
            className={`mt-1 text-2xl font-semibold ${
              stats.syncFailed > 0 ? "text-rose-600" : "text-slate-900"
            }`}
          >
            {stats.syncFailed}
          </p>
        </div>
      </div>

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
                  placeholder="Search work or designer..."
                  className="w-full sm:w-52 rounded-lg border border-slate-300 bg-white pl-8 sm:pl-9 pr-2.5 py-1.5 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <input
                  type="date"
                  aria-label="Filter by assignment date"
                  value={dateFilter}
                  onChange={(e) => {
                    setDateFilter(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-[134px] sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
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
            </div>

            <select
              aria-label="Filter by designer"
              value={designerFilter}
              onChange={(e) => {
                setDesignerFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none truncate"
            >
              <option value="all">All Designers</option>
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
              className="w-full sm:w-auto rounded-lg border border-slate-300 bg-white px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm text-slate-700 focus:border-indigo-500 focus:outline-none truncate"
            >
              <option value="all">All Categories</option>
              {TASK_PRIORITIES.map((p: TaskPriority) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredTasks.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="mx-auto h-11 w-11 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
              <ClipboardList className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-slate-900">
              {tasks.length === 0
                ? "No tasks assigned yet"
                : "No tasks match your filters"}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {tasks.length === 0
                ? "Click Add New Task to create your team's first task."
                : "Try clearing the search query or switching status tabs."}
            </p>
            {tasks.length === 0 ? (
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
                    <th className="py-3 px-3 w-52">Designer</th>
                    <th className="py-3 px-3">Work Description</th>
                    <th className="py-3 px-3 w-32">Category</th>
                    <th className="py-3 px-3 w-36">Company Sync</th>
                    <th className="py-3 pl-3 pr-5 text-right w-32">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedTasks.map((task) => {
                    const isBusy = Boolean(busyTaskIds[task.id]);
                    const isDeleting = confirmDeleteId === task.id;
                    const designerName =
                      task.designer?.name ?? "Unknown Designer";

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
                            aria-label={`Mark "${task.description}" as ${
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
                              aria-label={`Change designer for task`}
                              value={task.designer_id}
                              disabled={isBusy}
                              onChange={(e) =>
                                handleQuickReassign(task, e.target.value)
                              }
                              className="max-w-[145px] truncate rounded-md border border-transparent bg-transparent py-1 px-1.5 text-xs font-medium text-slate-800 hover:border-slate-300 hover:bg-white focus:border-indigo-500 focus:bg-white focus:outline-none cursor-pointer"
                            >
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
                            <ItemCountBadge count={getItemCount(task)} />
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

                        <td className="py-3.5 px-3 align-top whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <SyncStatusBadge
                              status={task.external_sync_status}
                              error={task.external_sync_error}
                            />
                            {task.external_sync_status === "failed" ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRetrySync(task.id)}
                                title="Retry external task creation"
                                className="rounded p-1 text-amber-700 hover:bg-amber-100 cursor-pointer"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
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
                const designerName = task.designer?.name ?? "Unknown Designer";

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
                          aria-label="Reassign designer"
                          value={task.designer_id}
                          disabled={isBusy}
                          onChange={(e) =>
                            handleQuickReassign(task, e.target.value)
                          }
                          className="max-w-[165px] truncate rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
                        >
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
                        {task.review_status ? (
                          <ReviewStatusBadge status={task.review_status} />
                        ) : null}
                        <SyncStatusBadge
                          status={task.external_sync_status}
                          error={task.external_sync_error}
                        />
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
                          {task.external_sync_status === "failed" ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRetrySync(task.id)}
                              aria-label="Retry external task creation"
                              title="Retry external task creation"
                              className="rounded-lg p-1.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
                            >
                              <RefreshCw className="h-4 w-4" />
                            </button>
                          ) : null}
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

      {isAddModalOpen ? (
        <AddTaskForm
          designers={designers}
          onClose={() => setIsAddModalOpen(false)}
          onTaskCreated={(result) => {
            setIsAddModalOpen(false);
            handleTaskCreated(result);
          }}
        />
      ) : null}

      {isExportModalOpen ? (
        <ExportDailyReportModal
          tasks={tasks}
          onClose={() => setIsExportModalOpen(false)}
          onExported={({ selectedDate, exportedCount, filename }) => {
            setIsExportModalOpen(false);
            showToast({
              tone: "success",
              title: "Daily Work Report Exported",
              detail: `Downloaded ${filename} with ${exportedCount} completed task${
                exportedCount === 1 ? "" : "s"
              } for ${formatDate(selectedDate)}.`,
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

      {editingTask ? (
        <EditTaskModal
          task={editingTask}
          designers={designers}
          onClose={() => setEditingTask(null)}
          onSave={(updated) => {
            setTasks((prev) =>
              prev.map((t) => (t.id === updated.id ? updated : t))
            );
            setEditingTask(null);
            router.refresh();
            showToast({
              tone: "success",
              title: "Task Updated",
              detail: "Task details updated on your dashboard.",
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
