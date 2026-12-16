import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { requireErpAccount } from "@/lib/integrations/vandmark/account";
import {
  ErpError,
  getErpTaskRequest,
  requireMyPendingRequest,
  type ErpAccount,
} from "@/lib/integrations/vandmark/erp-client";
import { isErpRequestId, requestDbError } from "@/lib/integrations/vandmark/requests";
import { erpDeadline, syncTaskToErp } from "@/lib/integrations/vandmark/sync";
import { isDateString } from "@/lib/tasks/load";
import { TASK_SELECT } from "@/lib/tasks/select";
import {
  MAX_TITLE_LENGTH,
  TASK_PRIORITIES,
  isWorkSource,
  parseTimeString,
  type ErpTaskRequest,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

export const maxDuration = 60;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/**
 * Approves an ERP task request: saves it as a DesignFlow task for the chosen
 * designer, then creates the ERP task, which accepts the request there. If the
 * ERP step fails the task is kept and can be retried from its ERP badge.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return auth.reason === "unauthenticated" ? fail("Unauthorized", 401) : fail("Forbidden", 403);
  }
  const { id } = await context.params;
  if (!isErpRequestId(id)) return fail("Invalid request ID.", 400);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON payload.", 400);
  }

  const assignedDate = String(body.assignedDate ?? "").trim();
  const designerId = String(body.designerId ?? "").trim();
  const priority = String(body.priority ?? "").trim() as TaskPriority;
  const workSource = body.workSource;
  const dueDate = String(body.dueDate ?? "").trim();
  const rawDueTime = String(body.dueTime ?? "").trim();
  const dueTime = rawDueTime ? parseTimeString(rawDueTime) : null;

  if (!isDateString(assignedDate)) return fail("Invalid assignment date.", 400);
  if (!UUID_REGEX.test(designerId)) return fail("Please select a team member.", 400);
  if (!isWorkSource(workSource)) return fail("Choose In-house or Outsource.", 400);
  if (!TASK_PRIORITIES.includes(priority)) return fail("Choose a work category.", 400);
  if (dueDate && !isDateString(dueDate)) return fail("Please select a valid due date.", 400);
  if (dueDate && dueDate < assignedDate) return fail("Due date cannot be in the past.", 400);
  if (rawDueTime && !dueTime) return fail("Please select a valid due time.", 400);
  if (dueTime && !dueDate) return fail("Set a due date before adding a due time.", 400);

  const { data: designer, error: designerError } = await auth.supabase
    .from("designers")
    .select("*")
    .eq("id", designerId)
    .maybeSingle();
  if (designerError) return fail(designerError.message, 500);
  if (!designer?.is_active) return fail("Please select an active team member.", 400);
  if (!designer.erp_employee_id) {
    return fail(`Link ${designer.name} to an ERP employee on the Team page first.`, 400);
  }

  let account: ErpAccount;
  let erpRequest: ErpTaskRequest;
  try {
    account = {
      ...(await requireErpAccount(auth.supabase, auth.manager)),
      deadline: startedAt + 20_000,
    };
    erpRequest = await requireMyPendingRequest(account, id);
  } catch (err) {
    return fail(
      err instanceof Error ? err.message : "Could not load the ERP request.",
      err instanceof ErpError && err.httpStatus === 409 ? 409 : 502
    );
  }

  const { data: inserted, error: insertError } = await auth.supabase
    .from("tasks")
    .insert({
      assigned_date: assignedDate,
      designer_id: designerId,
      title: erpRequest.title.slice(0, MAX_TITLE_LENGTH) || "Untitled request",
      description: erpRequest.description,
      priority,
      work_source: workSource,
      due_date: dueDate || null,
      due_time: dueTime,
      sync_to_erp: true,
      erp_request_id: id,
      created_by: auth.userId,
    })
    .select("id")
    .single();
  if (insertError || !inserted) {
    // Unique index on erp_request_id: someone approved it a moment ago.
    if (insertError?.code === "23505") {
      return fail("This request was already approved in DesignFlow.", 409);
    }
    return fail(insertError ? requestDbError(insertError) : "Failed to save the task.", 500);
  }

  const outcome = await syncTaskToErp(auth.supabase, inserted.id, auth.manager, {
    deadline: erpDeadline(startedAt),
  });

  // Confirm the ERP really closed the request, rather than assuming it did.
  let warning: string | null = null;
  if (outcome.status === "synced") {
    try {
      const after = await getErpTaskRequest({ ...account, deadline: startedAt + 56_000 }, id);
      if (after.status !== "ACCEPTED") {
        warning = `The ERP task was created, but the request still shows as ${
          after.status.toLowerCase() || "unknown"
        } on the ERP. Please check it there.`;
      }
    } catch {
      warning = "The ERP task was created, but its request status could not be confirmed.";
    }
  }

  const { data: task, error: loadError } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", inserted.id)
    .single();
  if (loadError || !task) return fail("Approved, but the task could not be loaded. Refresh the page.", 500);

  return NextResponse.json({ task: task as TaskItem, warning }, { status: 201 });
}
