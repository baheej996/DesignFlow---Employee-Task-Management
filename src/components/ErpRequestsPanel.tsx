"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ClipboardCheck, FileText, RefreshCw, X } from "lucide-react";
import { DueTimeSelect } from "./ui/DueTimeSelect";
import {
  TASK_PRIORITIES,
  WORK_SOURCES,
  WORK_SOURCE_LABELS,
  getLocalDateString,
  type Designer,
  type ErpTaskRequest,
  type TaskItem,
  type TaskPriority,
  type WorkSource,
} from "@/lib/types";

interface ErpRequestsPanelProps {
  designers: Designer[];
  formatDate: (date: string) => string;
  /** Called after a request was approved; `warning` is set when the ERP needs a check. */
  onApproved: (task: TaskItem, warning: string | null) => void;
  onRejected: (request: ErpTaskRequest) => void;
}

/** How often the ERP is checked for new requests while the dashboard is visible. */
const AUTO_REFRESH_MS = 2 * 60 * 1000;

const REQUEST_PRIORITY_STYLES: Record<ErpTaskRequest["priority"], string> = {
  URGENT: "border-rose-200 bg-rose-50 text-rose-700",
  HIGH: "border-orange-200 bg-orange-50 text-orange-700",
  MEDIUM: "border-sky-200 bg-sky-50 text-sky-700",
  LOW: "border-slate-200 bg-slate-50 text-slate-600",
};

const fieldClass =
  "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
const labelClass = "block text-xs font-medium text-slate-700 mb-1.5";

/** Task requests designers sent for approval on the ERP: review, approve or reject. */
export function ErpRequestsPanel({
  designers,
  formatDate,
  onApproved,
  onRejected,
}: ErpRequestsPanelProps) {
  const [requests, setRequests] = useState<ErpTaskRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<ErpTaskRequest | null>(null);

  // Bumped when a request is handled, so a check already under way can't bring it back.
  const handledCountRef = useRef(0);

  const load = useCallback(async () => {
    const handledAtStart = handledCountRef.current;
    try {
      const response = await fetch("/api/erp/requests");
      const data = (await response.json()) as {
        requests?: ErpTaskRequest[];
        error?: string;
      };
      if (!response.ok || !data.requests) {
        throw new Error(data.error || "Could not load ERP requests.");
      }
      if (handledCountRef.current === handledAtStart) setRequests(data.requests);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load ERP requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Deferred so the first load doesn't set state during the effect itself.
    const timer = window.setTimeout(load, 0);
    // New requests show up when the manager comes back to this tab.
    function handleVisible() {
      if (document.visibilityState === "visible") void load();
    }
    document.addEventListener("visibilitychange", handleVisible);
    const interval = window.setInterval(handleVisible, AUTO_REFRESH_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [load]);

  function removeRequest(id: string) {
    handledCountRef.current += 1;
    setRequests((prev) => prev.filter((r) => r.id !== id));
    setReviewing(null);
  }

  return (
    <section
      aria-labelledby="erp-requests-title"
      className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col min-h-0"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 border-b border-slate-200">
        <div className="flex items-center gap-2 min-w-0">
          <ClipboardCheck className="h-4 w-4 text-slate-500 shrink-0" />
          <h2
            id="erp-requests-title"
            className="text-sm font-semibold text-slate-900 truncate"
          >
            ERP Requests
          </h2>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`inline-flex min-w-6 justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
              requests.length > 0
                ? "bg-amber-100 text-amber-800"
                : "bg-slate-100 text-slate-500"
            }`}
          >
            {requests.length}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              void load();
            }}
            title="Check the ERP for new requests"
            aria-label="Refresh ERP requests"
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="px-4 py-3 text-xs text-rose-600 break-words">
          {error}
        </p>
      ) : null}

      {requests.length > 0 ? (
        <ul className="divide-y divide-slate-100 overflow-y-auto">
          {requests.map((request) => (
            <li key={request.id} className="px-4 py-3 space-y-2">
              <div className="text-sm leading-snug break-words">
                <span className="block font-semibold text-slate-900">{request.title}</span>
                {request.description ? (
                  <span className="mt-0.5 line-clamp-2 text-slate-600">
                    {request.description}
                  </span>
                ) : null}
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <span>{request.employeeName}</span>
                  <RequestPriorityBadge priority={request.priority} />
                  {request.dueDate ? <span>Due {formatDate(request.dueDate)}</span> : null}
                </div>
                <button
                  type="button"
                  onClick={() => setReviewing(request)}
                  className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  Review
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : !error ? (
        <p className="px-4 py-8 text-center text-xs text-slate-500">
          {loading ? "Checking the ERP…" : "No requests waiting for your approval."}
        </p>
      ) : null}

      {reviewing ? (
        <ReviewRequestModal
          key={reviewing.id}
          request={reviewing}
          designers={designers}
          onClose={() => setReviewing(null)}
          onApproved={(task, warning) => {
            removeRequest(reviewing.id);
            onApproved(task, warning);
          }}
          onRejected={() => {
            removeRequest(reviewing.id);
            onRejected(reviewing);
          }}
        />
      ) : null}
    </section>
  );
}

function RequestPriorityBadge({ priority }: { priority: ErpTaskRequest["priority"] }) {
  return (
    <span
      title="Priority requested on the ERP"
      className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${REQUEST_PRIORITY_STYLES[priority]}`}
    >
      {priority}
    </span>
  );
}

function ReviewRequestModal({
  request,
  designers,
  onClose,
  onApproved,
  onRejected,
}: {
  request: ErpTaskRequest;
  designers: Designer[];
  onClose: () => void;
  onApproved: (task: TaskItem, warning: string | null) => void;
  onRejected: () => void;
}) {
  const activeDesigners = designers.filter((d) => d.is_active);
  const requester = activeDesigners.find((d) => d.erp_employee_id === request.employeeId);
  const today = getLocalDateString();

  const [designerId, setDesignerId] = useState(requester?.id ?? "");
  // Deliberately not preselected: the manager classifies every request.
  const [workSource, setWorkSource] = useState<WorkSource | null>(null);
  const [priority, setPriority] = useState<TaskPriority>("Standard");
  const [dueDate, setDueDate] = useState(request.dueDate ?? "");
  const [dueTime, setDueTime] = useState("");
  const [busy, setBusy] = useState<"approve" | "reject" | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const overdue = Boolean(dueDate) && dueDate < today;

  async function send(action: "approve" | "reject") {
    setBusy(action);
    setError(null);
    try {
      const response = await fetch(`/api/erp/requests/${request.id}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          action === "approve"
            ? { assignedDate: today, designerId, workSource, priority, dueDate, dueTime }
            : {}
        ),
      });
      const data = (await response.json()) as {
        task?: TaskItem;
        warning?: string | null;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || `Could not ${action} the request.`);
      if (action === "reject") onRejected();
      else if (data.task) onApproved(data.task, data.warning ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not ${action} the request.`);
      setBusy(null);
    }
  }

  // Rendered on <body>: the dashboard's sticky sidebar would trap its z-index.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-request-title"
        className="w-full max-w-xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h3 id="review-request-title" className="text-base font-semibold text-slate-900">
            Review ERP Request
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send("approve");
          }}
          className="p-6 space-y-4"
        >
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-1.5 text-sm break-words">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              Requested by
              <span className="font-medium text-slate-700">{request.employeeName}</span>
              <RequestPriorityBadge priority={request.priority} />
            </div>
            <p className="font-semibold text-slate-900">{request.title}</p>
            {request.description ? (
              <p className="max-h-48 overflow-y-auto whitespace-pre-wrap text-slate-600">
                {request.description}
              </p>
            ) : null}
            {request.attachments.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {request.attachments.map((file) => (
                  <a
                    key={file.url}
                    href={file.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Open on the ERP"
                    className="inline-flex max-w-full items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                  >
                    <FileText className="h-3 w-3 shrink-0" />
                    <span className="truncate">{file.name}</span>
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          <fieldset>
            <legend className={labelClass}>Work Type</legend>
            <div className="grid grid-cols-2 gap-2">
              {WORK_SOURCES.map((source) => (
                <label
                  key={source}
                  className={`flex items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium cursor-pointer transition-colors has-focus-visible:ring-2 has-focus-visible:ring-indigo-500/40 ${
                    workSource === source
                      ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="request-work-source"
                    required
                    checked={workSource === source}
                    onChange={() => setWorkSource(source)}
                    className="sr-only"
                  />
                  {WORK_SOURCE_LABELS[source]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="request-designer" className={labelClass}>
                Assign To
              </label>
              <select
                id="request-designer"
                required
                value={designerId}
                onChange={(e) => setDesignerId(e.target.value)}
                className={fieldClass}
              >
                <option value="">Choose designer…</option>
                {activeDesigners.map((d) => (
                  <option key={d.id} value={d.id} disabled={!d.erp_employee_id}>
                    {d.name}
                    {d.erp_employee_id ? "" : " (not linked to ERP)"}
                  </option>
                ))}
              </select>
              {!requester ? (
                <p className="mt-1.5 text-[11px] text-amber-700">
                  {request.employeeName} isn&apos;t linked to a designer. Link them on the Team
                  page, or choose someone else.
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="request-priority" className={labelClass}>
                Work Priority / Category
              </label>
              <select
                id="request-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className={fieldClass}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="request-due-date" className={labelClass}>
                Due Date <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="request-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  if (!e.target.value) setDueTime("");
                }}
                className={fieldClass}
              />
              {overdue ? (
                <p className="mt-1.5 text-[11px] text-amber-700">
                  This date has passed. Choose today or later.
                </p>
              ) : null}
            </div>

            <div>
              <label htmlFor="request-due-time" className={labelClass}>
                Due Time
              </label>
              <DueTimeSelect
                id="request-due-time"
                disabled={!dueDate}
                value={dueTime}
                onChange={setDueTime}
              />
            </div>
          </div>

          {error ? (
            <p role="alert" className="text-sm text-rose-600 break-words">
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            {confirmReject ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => void send("reject")}
                  className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                >
                  {busy === "reject" ? "Rejecting…" : "Reject on ERP"}
                </button>
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={() => setConfirmReject(false)}
                  className="rounded-lg px-2 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setConfirmReject(true)}
                className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
              >
                Reject
              </button>
            )}
            <button
              type="submit"
              disabled={busy !== null || !workSource || !designerId || overdue}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {busy === "approve" ? "Approving…" : "Assign & Approve"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
