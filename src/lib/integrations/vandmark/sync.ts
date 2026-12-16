/*
 * SERVER ONLY. Sends DesignFlow tasks to the Vandmark ERP (create only).
 *
 * A task is sent once: it is claimed by switching it to "syncing" in a single
 * conditional update, so parallel requests can never create it twice, and a
 * task that is "synced" is never sent again. Edits in DesignFlow are not
 * copied to the ERP.
 *
 * Faults before the task is sent are retried here. Once it has been sent, a
 * missing reply may hide a success, so it is only sent again when the lead
 * confirms that the ERP doesn't have it.
 *
 * A task approved from an ERP task request carries that request's id; creating
 * it on the ERP is also what accepts the request there.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ERP_MAYBE_SENT, mayAlreadyBeOnErp } from "@/lib/tasks/erp-results";
import { getDueTime, getWorkSource, type ErpTaskRequest } from "@/lib/types";
import {
  ErpError,
  createErpTask,
  ensureErpSignIn,
  findErpCompanyId,
  getErpTaskRequest,
  type ErpAccount,
  type ErpTaskInput,
} from "./erp-client";
import { NO_ERP_LOGIN, loadErpAccount } from "./account";

/** In-house tasks always go under this ERP company. */
const INHOUSE_COMPANY = process.env.VANDMARK_ERP_INHOUSE_COMPANY?.trim() || "Vandmark";
/** The team's time zone; due dates/times in DesignFlow are local to it. */
const UTC_OFFSET = process.env.VANDMARK_ERP_UTC_OFFSET?.trim() || "+05:30";
/** A task stuck in "syncing" this long (e.g. a crashed request) may be retried. */
const STALE_SYNC_MS = 3 * 60 * 1000;
/** Routes that send tasks may run for 60 s; this leaves time to save the result. */
const SYNC_BUDGET_MS = 52_000;
/** Time kept free for creating the task once everything before it is done. */
const CREATE_RESERVE_MS = 25_000;
/** Pauses before trying again after a temporary ERP fault. */
const RETRY_PAUSES_MS = [2_000, 4_000, 8_000];

export type ErpSyncOutcome =
  | { status: "synced"; externalTaskId: string | null }
  | { status: "already_synced" }
  | { status: "skipped"; reason: string }
  | { status: "waiting"; reason: string }
  | { status: "failed"; reason: string };

/** Today's date in the team's time zone, YYYY-MM-DD. */
function teamToday(now = new Date()): string {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(UTC_OFFSET);
  const offsetMin = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 330;
  return new Date(now.getTime() + offsetMin * 60_000).toISOString().slice(0, 10);
}

/**
 * ERP priority from how soon the task is due:
 * overdue or under 6h → URGENT, under 24h → HIGH, under 3 days → MEDIUM, later → LOW.
 * Tasks without a due date are sent as due today with MEDIUM.
 */
export function erpPriorityFor(
  dueDate: string | null,
  dueTime: string,
  now = new Date()
): ErpTaskInput["priority"] {
  if (!dueDate) return "MEDIUM";
  const deadline = new Date(`${dueDate}T${dueTime || "23:59"}:00${UTC_OFFSET}`);
  const hours = (deadline.getTime() - now.getTime()) / 3_600_000;
  if (hours < 6) return "URGENT";
  if (hours < 24) return "HIGH";
  if (hours < 72) return "MEDIUM";
  return "LOW";
}

interface TaskRow {
  id: string;
  title?: string | null;
  description: string;
  due_date: string | null;
  due_time: string | null;
  work_source: string | null;
  sync_to_erp: boolean | null;
  designer_id: string | null;
  external_idempotency_key: string;
  external_sync_status: string;
  external_sync_error: string | null;
  external_synced_at: string | null;
  erp_request_id?: string | null;
  designer: { name: string; erp_employee_id: string | null } | null;
}

async function setStatus(
  supabase: SupabaseClient,
  taskId: string,
  status: "pending" | "failed" | "not_configured",
  message: string
) {
  await supabase
    .from("tasks")
    .update({ external_sync_status: status, external_sync_error: message })
    .eq("id", taskId)
    .neq("external_sync_status", "synced");
}

async function log(
  supabase: SupabaseClient,
  task: TaskRow,
  status: "synced" | "failed" | "not_configured",
  details: { externalTaskId?: string | null; message?: string; httpStatus?: number; summary?: Record<string, unknown> }
) {
  await supabase.from("integration_logs").insert({
    task_id: task.id,
    idempotency_key: task.external_idempotency_key,
    adapter_mode: "rest_api",
    status,
    external_task_id: details.externalTaskId ?? null,
    request_summary: { target: "vandmark_erp", ...(details.summary ?? {}) },
    response_status: details.httpStatus ?? null,
    error_message: details.message ?? null,
  });
}

/** When work started at `startedAt` must be finished, for syncTaskToErp's deadline. */
export function erpDeadline(startedAt: number): number {
  return startedAt + SYNC_BUDGET_MS;
}

/** Whether another task can still be sent before this deadline. */
export function hasTimeToSend(deadline: number): boolean {
  return Date.now() < deadline - CREATE_RESERVE_MS;
}

/** Runs a step that can't create anything, again after temporary faults while time allows. */
async function withRetries<T>(step: () => Promise<T>, until: number): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await step();
    } catch (err) {
      const pause = RETRY_PAUSES_MS[attempt];
      const again = err instanceof ErpError && err.temporary && !err.maybeCreated;
      if (!again || pause === undefined || Date.now() + pause >= until) throw err;
      await new Promise((resolve) => setTimeout(resolve, pause));
    }
  }
}

/** Records that the lead found this task on the ERP, so it is never sent there. */
export async function markTaskAlreadyOnErp(
  supabase: SupabaseClient,
  taskId: string
): Promise<ErpSyncOutcome> {
  const { data, error } = await supabase
    .from("tasks")
    .update({
      external_sync_status: "synced",
      external_sync_error: null,
      external_synced_at: new Date().toISOString(),
    })
    .eq("id", taskId)
    .eq("sync_to_erp", true)
    .eq("external_sync_status", "failed")
    .select("*");
  if (error) return { status: "failed", reason: error.message };
  if (!data || data.length === 0) {
    return { status: "skipped", reason: "This task has changed. Refresh the page." };
  }
  await log(supabase, data[0] as unknown as TaskRow, "synced", {
    message: "Marked by the lead as already on the ERP; nothing was sent.",
  });
  return { status: "already_synced" };
}

/** Sends one task to the ERP if it is marked for it and not yet sent. */
export async function syncTaskToErp(
  supabase: SupabaseClient,
  taskId: string,
  manager: { user_id: string; is_owner: boolean },
  {
    deadline = erpDeadline(Date.now()),
    confirmedMissing = false,
  }: {
    deadline?: number;
    /** The lead checked that the ERP doesn't have this task. */
    confirmedMissing?: boolean;
  } = {}
): Promise<ErpSyncOutcome> {
  const { data, error } = await supabase
    .from("tasks")
    .select(
      // `*` picks up `title` once migration 0011 is applied, and still works before.
      "*, designer:designers ( name, erp_employee_id )"
    )
    .eq("id", taskId)
    .single();
  if (error || !data) {
    return { status: "failed", reason: error?.message || "Task not found." };
  }
  const task = data as unknown as TaskRow;

  if (!task.sync_to_erp) return { status: "skipped", reason: "Task is DesignFlow only." };
  if (task.external_sync_status === "synced") return { status: "already_synced" };

  // Checked before anything below can replace the saved warning.
  if (mayAlreadyBeOnErp(task) && !confirmedMissing) {
    return { status: "failed", reason: task.external_sync_error ?? ERP_MAYBE_SENT };
  }
  if (task.external_sync_status === "syncing") {
    const startedAt = Date.parse(task.external_synced_at ?? "") || 0;
    if (Date.now() - startedAt < STALE_SYNC_MS) {
      return { status: "skipped", reason: "Task is already being sent." };
    }
    // An earlier attempt was cut off, possibly after the ERP had the task.
    if (!task.erp_request_id) {
      const reason = `${ERP_MAYBE_SENT} Sending it was interrupted.`;
      await setStatus(supabase, task.id, "failed", reason);
      return { status: "failed", reason };
    }
  }

  if (!task.designer_id || !task.designer) {
    const reason = "Waiting for a team member to be assigned.";
    await setStatus(supabase, task.id, "pending", reason);
    return { status: "waiting", reason };
  }
  if (!task.designer.erp_employee_id) {
    const reason = `${task.designer.name} is not linked to an ERP employee (Team page).`;
    await setStatus(supabase, task.id, "not_configured", reason);
    return { status: "waiting", reason };
  }
  let account: ErpAccount | null;
  try {
    account = await loadErpAccount(supabase, manager);
  } catch (err) {
    const reason = err instanceof Error ? err.message : "Could not load your ERP login.";
    await setStatus(supabase, task.id, "failed", reason);
    return { status: "failed", reason };
  }
  if (!account) {
    await setStatus(supabase, task.id, "not_configured", NO_ERP_LOGIN);
    return { status: "waiting", reason: NO_ERP_LOGIN };
  }

  const prepareUntil = deadline - CREATE_RESERVE_MS;
  if (!hasTimeToSend(deadline)) {
    const reason = "Not sent yet, because the ERP was slow. Click Send to add it.";
    await setStatus(supabase, task.id, "pending", reason);
    return { status: "waiting", reason };
  }

  // Claim the task: only one request can move it to "syncing", and only from
  // the state read above (each claim changes external_synced_at).
  const nowIso = new Date().toISOString();
  const claim = supabase
    .from("tasks")
    .update({ external_sync_status: "syncing", external_sync_error: null, external_synced_at: nowIso })
    .eq("id", task.id)
    .eq("sync_to_erp", true)
    .eq("external_sync_status", task.external_sync_status);
  const { data: claimed, error: claimError } = await (
    task.external_synced_at
      ? claim.eq("external_synced_at", task.external_synced_at)
      : claim.is("external_synced_at", null)
  ).select("id");
  if (claimError) return { status: "failed", reason: claimError.message };
  if (!claimed || claimed.length === 0) {
    return { status: "skipped", reason: "Task is already being sent." };
  }

  const dueTime = getDueTime(task);
  const isInhouse = getWorkSource(task) === "inhouse";
  const summary = {
    designer: task.designer.name,
    erpEmployeeId: task.designer.erp_employee_id,
    type: isInhouse ? "inhouse" : "project",
    ...(task.erp_request_id ? { erpRequestId: task.erp_request_id } : {}),
  };

  try {
    // Re-read the request first: it may have been handled since, either on the
    // ERP itself or by an earlier attempt whose reply never arrived.
    const preparing: ErpAccount = { ...account, deadline: prepareUntil };
    await withRetries(() => ensureErpSignIn(preparing), prepareUntil);
    const requestId = task.erp_request_id;
    const request: ErpTaskRequest | null = requestId
      ? await withRetries(() => getErpTaskRequest(preparing, requestId), prepareUntil)
      : null;
    if (request?.status === "ACCEPTED") {
      await supabase
        .from("tasks")
        .update({
          external_sync_status: "synced",
          external_sync_error: null,
          external_synced_at: new Date().toISOString(),
        })
        .eq("id", task.id);
      await log(supabase, task, "synced", {
        message: "The request was already accepted on the ERP; no task was created.",
        summary,
      });
      return { status: "already_synced" };
    }
    if (request && request.status !== "PENDING") {
      throw new ErpError(
        `The ERP request is no longer pending (${request.status.toLowerCase() || "unknown status"}).`
      );
    }

    const input: ErpTaskInput = {
      // The work title; older tasks without one fall back to the description.
      title: task.title?.trim() || task.description,
      dueDate: task.due_date || teamToday(),
      dueTime: task.due_date ? dueTime : "",
      assignedTo: task.designer.erp_employee_id,
      // A request keeps the priority the designer asked for.
      priority: request?.priority ?? erpPriorityFor(task.due_date, dueTime),
      companyId: isInhouse
        ? await withRetries(() => findErpCompanyId(preparing, INHOUSE_COMPANY), prepareUntil)
        : null,
      ...(request ? { description: task.description, taskRequestId: request.id } : {}),
    };
    // Retried only while the ERP was never reached, so it can't create two.
    const externalTaskId = await withRetries(
      () => createErpTask({ ...account, deadline }, input),
      prepareUntil
    );

    await supabase
      .from("tasks")
      .update({
        external_sync_status: "synced",
        external_task_id: externalTaskId,
        external_sync_error: null,
        external_synced_at: new Date().toISOString(),
      })
      .eq("id", task.id);
    await log(supabase, task, "synced", {
      externalTaskId,
      summary: { ...summary, priority: input.priority, dueDate: input.dueDate },
    });
    return { status: "synced", externalTaskId };
  } catch (err) {
    let reason = err instanceof Error ? err.message : "Sending to the ERP failed.";
    if (err instanceof ErpError && !task.erp_request_id) {
      if (err.maybeCreated) reason = `${ERP_MAYBE_SENT} ${reason}`;
      else if (err.temporary) reason += " The task was not sent.";
    }
    await supabase
      .from("tasks")
      .update({ external_sync_status: "failed", external_sync_error: reason })
      .eq("id", task.id);
    await log(supabase, task, "failed", {
      message: reason,
      httpStatus: err instanceof ErpError ? err.httpStatus : undefined,
      summary,
    });
    return { status: "failed", reason };
  }
}
