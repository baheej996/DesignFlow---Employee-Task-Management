import type { TaskItem } from "@/lib/types";

/** Summary of how tasks marked "Add to ERP" fared, or null if none were. */
export function describeErpResults(
  list: TaskItem[]
): { text: string; problem: boolean } | null {
  const marked = list.filter((t) => t.sync_to_erp && t.designer_id);
  if (marked.length === 0) return null;
  const synced = marked.filter((t) => t.external_sync_status === "synced").length;
  const notSent = marked.length - synced;
  if (notSent === 0) {
    return { text: synced === 1 ? "Added to the ERP." : `All ${synced} added to the ERP.`, problem: false };
  }
  const reason = marked.find((t) => t.external_sync_status !== "synced")?.external_sync_error;
  return {
    text: `${notSent} not added to the ERP${reason ? `: ${reason}` : "."}`,
    problem: true,
  };
}
