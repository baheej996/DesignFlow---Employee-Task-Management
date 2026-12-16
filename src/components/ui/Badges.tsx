import {
  WORK_SOURCE_LABELS,
  type ColorToken,
  type ExternalSyncStatus,
  type ReviewStatus,
  type TaskPriority,
  type WorkSource,
} from "@/lib/types";
import { mayAlreadyBeOnErp } from "@/lib/tasks/erp-results";

export { DueDateBadge } from "./DueDateBadge";

const REVIEW_STATUS_META: Record<
  ReviewStatus,
  { label: string; className: string; dot: string }
> = {
  not_submitted: {
    label: "Not Submitted",
    className: "bg-slate-50 text-slate-600 border-slate-200",
    dot: "bg-slate-400",
  },
  submitted: {
    label: "Awaiting Review",
    className: "bg-sky-50 text-sky-700 border-sky-200",
    dot: "bg-sky-500",
  },
  revision_required: {
    label: "Revision Required",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  approved: {
    label: "Approved",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  reopened: {
    label: "Reopened",
    className: "bg-violet-50 text-violet-700 border-violet-200",
    dot: "bg-violet-500",
  },
};

export function reviewStatusLabel(status: ReviewStatus): string {
  return REVIEW_STATUS_META[status]?.label ?? status;
}

export function ReviewStatusBadge({
  status,
  size = "sm",
}: {
  status: ReviewStatus;
  size?: "sm" | "md";
}) {
  const meta = REVIEW_STATUS_META[status] ?? REVIEW_STATUS_META.not_submitted;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-medium whitespace-nowrap ${
        size === "md" ? "px-2 py-0.5 text-xs" : "px-1.5 py-0.5 text-[10px]"
      } ${meta.className}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

const PRIORITY_STYLES: Record<TaskPriority, string> = {
  Major: "bg-rose-50 text-rose-700 border-rose-200 ring-rose-600/10",
  Complex: "bg-amber-50 text-amber-700 border-amber-200 ring-amber-600/10",
  Standard: "bg-sky-50 text-sky-700 border-sky-200 ring-sky-600/10",
  Routine: "bg-slate-100 text-slate-700 border-slate-200 ring-slate-500/10",
};

const PRIORITY_DOTS: Record<TaskPriority, string> = {
  Major: "bg-rose-500",
  Complex: "bg-amber-500",
  Standard: "bg-sky-500",
  Routine: "bg-slate-400",
};

export function PriorityBadge({ priority }: { priority: TaskPriority }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${PRIORITY_STYLES[priority]}`}
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOTS[priority]}`} />
      {priority}
    </span>
  );
}

/** Shows how many items were delivered under a task; hidden for a count of 1. */
export function ItemCountBadge({ count }: { count: number }) {
  if (count <= 1) return null;
  return (
    <span
      title={`${count} items delivered under this task`}
      className="inline-flex items-center whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700"
    >
      ×{count}
    </span>
  );
}

/** Marks a task as in-house or outsourced work. */
export function WorkSourceBadge({ source }: { source: WorkSource }) {
  return (
    <span
      title={
        source === "outsource" ? "Outsourced work" : "Done in-house by the team"
      }
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${
        source === "outsource"
          ? "border-orange-200 bg-orange-50 text-orange-700"
          : "border-slate-200 bg-slate-50 text-slate-600"
      }`}
    >
      {WORK_SOURCE_LABELS[source]}
    </span>
  );
}

/**
 * Shows whether a task marked "Also add to ERP" reached the company ERP.
 * Hidden for DesignFlow-only tasks. When `onSend` is given, a task that was
 * not sent (or failed) can be dealt with from the badge.
 */
export function ErpStatusBadge({
  task,
  onSend,
  busy = false,
}: {
  task: {
    sync_to_erp?: boolean;
    designer_id: string | null;
    external_sync_status: ExternalSyncStatus;
    external_sync_error: string | null;
    external_task_id: string | null;
    erp_request_id?: string | null;
  };
  onSend?: () => void;
  busy?: boolean;
}) {
  if (!task.sync_to_erp) return null;

  const base =
    "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[10px] font-medium";

  if (task.external_sync_status === "synced") {
    return (
      <span
        title={
          task.external_task_id
            ? `Added to the company ERP (ERP task #${task.external_task_id})`
            : "Added to the company ERP"
        }
        className={`${base} border-emerald-200 bg-emerald-50 text-emerald-700`}
      >
        ERP ✓
      </span>
    );
  }

  if (task.external_sync_status === "syncing" || busy) {
    const sending = `${base} border-sky-200 bg-sky-50 text-sky-700`;
    // Clickable, because an attempt that was cut off stays in this state.
    return onSend && !busy ? (
      <button
        type="button"
        onClick={onSend}
        title="If this stays for more than 3 minutes, click to check it."
        className={`${sending} cursor-pointer`}
      >
        ERP: sending…
      </button>
    ) : (
      <span className={sending}>ERP: sending…</span>
    );
  }

  const unsure = mayAlreadyBeOnErp(task);
  if (!task.designer_id && !unsure) {
    return (
      <span
        title="Will be added to the company ERP once a team member is assigned"
        className={`${base} border-slate-200 bg-slate-50 text-slate-500`}
      >
        ERP: after assigning
      </span>
    );
  }

  const failed = task.external_sync_status === "failed";
  const label = unsure ? "Check ERP first" : failed ? "ERP failed" : "ERP: not sent";
  const style = failed && !unsure
    ? "border-rose-200 bg-rose-50 text-rose-700"
    : "border-amber-200 bg-amber-50 text-amber-800";
  const title = task.external_sync_error || "Not added to the company ERP yet";

  if (!onSend) {
    return (
      <span title={title} className={`${base} ${style}`}>
        {label}
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onSend}
      title={`${title}\n${failed ? "Click to choose what to do." : "Click to send to the ERP."}`}
      className={`${base} ${style} hover:brightness-95 cursor-pointer`}
    >
      {unsure ? label : `${label} · ${failed ? "Retry" : "Send"}`}
    </button>
  );
}

const AVATAR_COLORS: Record<ColorToken, string> = {
  indigo: "bg-indigo-100 text-indigo-700 border-indigo-200",
  sky: "bg-sky-100 text-sky-700 border-sky-200",
  emerald: "bg-emerald-100 text-emerald-700 border-emerald-200",
  amber: "bg-amber-100 text-amber-700 border-amber-200",
  rose: "bg-rose-100 text-rose-700 border-rose-200",
  violet: "bg-violet-100 text-violet-700 border-violet-200",
};

export function DesignerAvatar({
  name,
  color = "indigo",
}: {
  name: string;
  color?: ColorToken;
}) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <span
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
        AVATAR_COLORS[color] ?? AVATAR_COLORS.indigo
      }`}
    >
      {initials || "D"}
    </span>
  );
}

export function SyncStatusBadge({
  status,
  error,
}: {
  status: ExternalSyncStatus;
  error?: string | null;
}) {
  if (status === "synced") {
    return (
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
        Synced
      </span>
    );
  }

  if (status === "failed") {
    return (
      <span
        title={error || "External creation failed"}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-rose-50 border border-rose-200 px-2 py-0.5 text-[11px] font-medium text-rose-700"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
        Sync Failed
      </span>
    );
  }

  if (status === "not_configured") {
    return (
      <span
        title={error || "External integration not configured"}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600"
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
        Local Only
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-medium text-amber-700">
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
      Pending Sync
    </span>
  );
}
