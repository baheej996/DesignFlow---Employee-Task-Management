"use client";

import { ErpRequestsPanel } from "./ErpRequestsPanel";
import { PageHeader } from "./ui/PageHeader";
import { ToastPopup, useToast } from "./ui/Toast";
import type { Designer, TaskItem } from "@/lib/types";

/** Dedicated page for approving or rejecting ERP task requests. */
export function ErpRequestsView({
  designers,
  loadError,
}: {
  designers: Designer[];
  loadError: string | null;
}) {
  const { toast, showToast, dismissToast } = useToast();

  function handleApproved(task: TaskItem, warning: string | null) {
    const designerName = task.designer?.name ?? "the team member";
    if (task.external_sync_status === "synced") {
      showToast({
        tone: warning ? "warning" : "success",
        title: "Request Approved",
        detail: warning || `Assigned to ${designerName} and accepted on the ERP.`,
      });
    } else {
      showToast({
        tone: "error",
        title: "Not Accepted on ERP Yet",
        detail: `Saved for ${designerName}, but the ERP step failed: ${
          task.external_sync_error || "unknown error"
        } Retry from the task's ERP badge on the dashboard.`,
      });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="ERP Requests"
        description="Tasks team members requested on the ERP, waiting for your approval."
        error={loadError}
      />
      <ToastPopup toast={toast} onDismiss={dismissToast} />
      <ErpRequestsPanel
        designers={designers}
        onApproved={handleApproved}
        onRejected={(request) =>
          showToast({
            tone: "info",
            title: "Request Rejected",
            detail: `"${request.title}" was rejected on the ERP.`,
          })
        }
      />
    </div>
  );
}
