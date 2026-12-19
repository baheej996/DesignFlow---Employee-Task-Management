import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { parseCompletedAt } from "@/lib/tasks/load";
import { syncTaskToErp } from "@/lib/integrations/vandmark/sync";
import {
  MAX_ITEM_COUNT,
  MAX_TITLE_LENGTH,
  TASK_PRIORITIES,
  isWorkSource,
  parseItemCount,
  parseTimeString,
  type TaskItem,
  type TaskPriority,
} from "@/lib/types";

// Assigning a designer may also send the task to the ERP.
export const maxDuration = 60;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};

  if ("assignedDate" in body) {
    const assignedDate = String(body.assignedDate ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(assignedDate)) {
      return NextResponse.json(
        { error: "Invalid assignment date." },
        { status: 400 }
      );
    }
    updates.assigned_date = assignedDate;
  }

  if ("designerId" in body) {
    // null or "" moves the task back to unassigned.
    const designerId = String(body.designerId ?? "").trim();
    if (designerId && !UUID_REGEX.test(designerId)) {
      return NextResponse.json(
        { error: "Invalid team member ID." },
        { status: 400 }
      );
    }
    updates.designer_id = designerId || null;
  }

  if ("title" in body) {
    // null or "" clears the title.
    const title = String(body.title ?? "").trim();
    if (title.length > MAX_TITLE_LENGTH) {
      return NextResponse.json(
        { error: `Work title must be at most ${MAX_TITLE_LENGTH} characters.` },
        { status: 400 }
      );
    }
    updates.title = title || null;
  }

  if ("description" in body) {
    // An empty description is allowed as long as the task keeps a title.
    const description = String(body.description ?? "").trim();
    if (!description) {
      let title = "title" in body ? String(updates.title ?? "") : "";
      if (!("title" in body)) {
        const { data: current } = await auth.supabase
          .from("tasks")
          .select("*")
          .eq("id", id)
          .maybeSingle();
        title = String((current as { title?: string | null } | null)?.title ?? "").trim();
      }
      if (!title) {
        return NextResponse.json(
          { error: "Enter a work title or a work description." },
          { status: 400 }
        );
      }
    }
    updates.description = description;
  } else if ("title" in body && !updates.title) {
    // Clearing the title is only allowed while the task has a description.
    const { data: current } = await auth.supabase
      .from("tasks")
      .select("description")
      .eq("id", id)
      .maybeSingle();
    if (!String(current?.description ?? "").trim()) {
      return NextResponse.json(
        { error: "Enter a work title or a work description." },
        { status: 400 }
      );
    }
  }

  if ("priority" in body) {
    const priority = String(body.priority ?? "").trim() as TaskPriority;
    if (!TASK_PRIORITIES.includes(priority)) {
      return NextResponse.json(
        { error: "Invalid work category/priority." },
        { status: 400 }
      );
    }
    updates.priority = priority;
  }

  if ("itemCount" in body) {
    const itemCount = parseItemCount(body.itemCount);
    if (itemCount === null) {
      return NextResponse.json(
        { error: `Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.` },
        { status: 400 }
      );
    }
    updates.item_count = itemCount;
  }

  if ("workSource" in body) {
    if (!isWorkSource(body.workSource)) {
      return NextResponse.json(
        { error: "Work type must be In-house or Outsource." },
        { status: 400 }
      );
    }
    updates.work_source = body.workSource;
  }

  if ("dueDate" in body) {
    // null or "" clears the due date.
    const dueDate = String(body.dueDate ?? "").trim();
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return NextResponse.json({ error: "Invalid due date." }, { status: 400 });
    }
    if (
      dueDate &&
      typeof updates.assigned_date === "string" &&
      dueDate < updates.assigned_date
    ) {
      return NextResponse.json(
        { error: "Due date cannot be before the assignment date." },
        { status: 400 }
      );
    }
    updates.due_date = dueDate || null;
    // Clearing the due date also clears its time.
    if (!dueDate) updates.due_time = null;
  }

  if ("dueTime" in body) {
    // null or "" clears the due time (the task is then due at end of day).
    const rawDueTime = String(body.dueTime ?? "").trim();
    const dueTime = rawDueTime ? parseTimeString(rawDueTime) : null;
    if (rawDueTime && !dueTime) {
      return NextResponse.json({ error: "Invalid due time." }, { status: 400 });
    }
    if (dueTime && updates.due_date === null) {
      return NextResponse.json(
        { error: "Set a due date before adding a due time." },
        { status: 400 }
      );
    }
    updates.due_time = dueTime;
  }

  if ("syncToErp" in body) {
    updates.sync_to_erp = body.syncToErp === true;
  }

  // The completion time decides which day's work report a task is in, so it
  // only changes when the task is ticked or unticked, or a "Done on" day is sent.
  if ("isCompleted" in body || "completedAt" in body) {
    const rawCompletedAt = String(body.completedAt ?? "").trim();
    const completedAt = parseCompletedAt(rawCompletedAt);
    if (rawCompletedAt && !completedAt) {
      return NextResponse.json(
        { error: "The completed date can't be in the future." },
        { status: 400 }
      );
    }
    const { data: current, error: currentError } = await auth.supabase
      .from("tasks")
      .select("is_completed")
      .eq("id", id)
      .maybeSingle();
    if (currentError) {
      return NextResponse.json({ error: currentError.message }, { status: 500 });
    }
    const wasCompleted = Boolean(current?.is_completed);
    const isCompleted = "isCompleted" in body ? Boolean(body.isCompleted) : wasCompleted;
    if (isCompleted !== wasCompleted) {
      updates.is_completed = isCompleted;
      updates.completed_at = isCompleted
        ? completedAt ?? new Date().toISOString()
        : null;
    } else if (isCompleted && completedAt) {
      updates.completed_at = completedAt;
    } else if ("isCompleted" in body) {
      // Unchanged: still saved, so an edit that only resends it isn't refused.
      updates.is_completed = isCompleted;
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided for update." },
      { status: 400 }
    );
  }

  // A task already created on the ERP, or approved from an ERP request (which
  // would otherwise stay pending there), stays marked as such.
  if (updates.sync_to_erp === false) {
    const { data: current } = await auth.supabase
      .from("tasks")
      // `*` keeps this working before migration 0013 adds erp_request_id.
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (current?.external_sync_status === "synced" || current?.erp_request_id) {
      delete updates.sync_to_erp;
      if (Object.keys(updates).length === 0) {
        return NextResponse.json(
          { error: "This task is linked to the ERP; it can't be made DesignFlow-only." },
          { status: 400 }
        );
      }
    }
  }

  // IMPORTANT: Edits and completion updates are strictly local to this system.
  // We never modify, update, or delete tasks on the existing company website.
  const { data: updated, error } = await auth.supabase
    .from("tasks")
    .update(updates)
    .eq("id", id)
    .select(TASK_SELECT)
    .single();
  let data = updated as TaskItem | null;

  // Send to the ERP when a designer is assigned or the ERP option is switched
  // on (create only; a task already on the ERP is never sent again).
  if (
    !error &&
    data?.sync_to_erp &&
    data.designer_id &&
    data.external_sync_status !== "synced" &&
    ("designerId" in body || updates.sync_to_erp === true)
  ) {
    await syncTaskToErp(auth.supabase, id, auth.manager);
    const { data: refreshed } = await auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .eq("id", id)
      .single();
    if (refreshed) data = refreshed as TaskItem;
  }

  if (error) {
    // tasks_due_date_check: the new assignment date is after the saved due date.
    if (error.code === "23514" && error.message.includes("due_date")) {
      return NextResponse.json(
        { error: "Due date cannot be before the assignment date." },
        { status: 400 }
      );
    }
    // tasks_due_time_check: a due time without a due date.
    if (error.code === "23514" && error.message.includes("due_time")) {
      return NextResponse.json(
        { error: "Set a due date before adding a due time." },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ task: data });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  // IMPORTANT: Deletion is strictly local; never delete tasks on the existing company website.
  const { error } = await auth.supabase.from("tasks").delete().eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
