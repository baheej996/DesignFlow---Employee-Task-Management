import type { TaskItem } from "@/lib/types";

/** Starts the saved error of a task the ERP may have created without confirming it. */
export const ERP_MAYBE_SENT = "The ERP may already have this task.";

// Saved before that wording existed, for failures that didn't say whether the task arrived.
const OLD_UNCERTAIN_ERRORS = [
  "The ERP did not respond in time.",
  "Could not reach the ERP.",
  "The ERP rejected the task (HTTP 5",
];

/**
 * Whether sending this task again could create it on the ERP twice. A task
 * approved from an ERP request can't: the request is checked before each send.
 */
export function mayAlreadyBeOnErp(task: {
  external_sync_status: string;
  external_sync_error: string | null;
  erp_request_id?: string | null;
}): boolean {
  if (task.external_sync_status !== "failed" || task.erp_request_id) return false;
  const reason = task.external_sync_error ?? "";
  return (
    reason.startsWith(ERP_MAYBE_SENT) ||
    OLD_UNCERTAIN_ERRORS.some((old) =>
      old.endsWith(".") ? reason === old : reason.startsWith(old)
    )
  );
}

/** Summary of how tasks marked "Add to ERP" fared, or null if none were. */
export function describeErpResults(
  list: TaskItem[]
): { text: string; problem: boolean } | null {
  const marked = list.filter((t) => t.sync_to_erp && t.designer_id);
  if (marked.length === 0) return null;
  const missing = marked.filter((t) => t.external_sync_status !== "synced");
  if (missing.length === 0) {
    return {
      text: marked.length === 1 ? "Added to the ERP." : `All ${marked.length} added to the ERP.`,
      problem: false,
    };
  }
  const unsure = missing.filter(mayAlreadyBeOnErp).length;
  if (unsure > 0) {
    return {
      text: `The ERP didn't confirm ${unsure} of ${marked.length}. Look for "Check ERP first" on the dashboard.`,
      problem: true,
    };
  }
  const reason = missing[0].external_sync_error;
  return {
    text: `${missing.length} not added to the ERP${reason ? `: ${reason}` : "."}`,
    problem: true,
  };
}
