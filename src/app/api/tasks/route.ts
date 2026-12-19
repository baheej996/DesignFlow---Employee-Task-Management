import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import {
  isDateString,
  isTimestampString,
  loadTasks,
  parseCompletedAt,
} from "@/lib/tasks/load";
import { erpDeadline, hasTimeToSend, syncTaskToErp } from "@/lib/integrations/vandmark/sync";
import {
  MAX_BULK_TASKS,
  MAX_ITEM_COUNT,
  MAX_TITLE_LENGTH,
  TASK_PRIORITIES,
  isWorkSource,
  parseItemCount,
  parseTimeString,
  type TaskItem,
  type TaskPriority,
  type WorkSource,
} from "@/lib/types";

// Creating tasks may also send them to the ERP, one request per task.
export const maxDuration = 60;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Lists tasks newest first. Optional query params (all inclusive):
 *   from=YYYY-MM-DD, to=YYYY-MM-DD, designerId=<uuid>
 * and completedFrom / completedTo (ISO timestamps; To is exclusive) for tasks
 * completed in a period. With no params, returns every task.
 */
export async function GET(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const params = request.nextUrl.searchParams;
  const from = params.get("from");
  const to = params.get("to");
  const designerId = params.get("designerId");
  const completedFrom = params.get("completedFrom");
  const completedTo = params.get("completedTo");

  if ((from && !isDateString(from)) || (to && !isDateString(to))) {
    return NextResponse.json(
      { error: "from and to must be dates in YYYY-MM-DD format." },
      { status: 400 }
    );
  }
  if (designerId && !UUID_REGEX.test(designerId)) {
    return NextResponse.json({ error: "Invalid team member ID." }, { status: 400 });
  }
  if (
    (completedFrom && !isTimestampString(completedFrom)) ||
    (completedTo && !isTimestampString(completedTo))
  ) {
    return NextResponse.json(
      { error: "completedFrom and completedTo must be date-times." },
      { status: 400 }
    );
  }

  const { tasks, error } = await loadTasks(auth.supabase, {
    from,
    to,
    designerId,
    completedFrom: completedFrom && new Date(completedFrom).toISOString(),
    completedTo: completedTo && new Date(completedTo).toISOString(),
  });

  if (error) {
    return NextResponse.json({ error }, { status: 500 });
  }

  return NextResponse.json({ tasks });
}

interface ValidTaskInput {
  assignedDate: string;
  designerId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  itemCount: number;
  workSource: WorkSource;
  dueDate: string | null;
  dueTime: string | null;
  syncToErp: boolean;
  isCompleted: boolean;
  /** When it was completed, if not now (work logged after the day it was done). */
  completedAt: string | null;
  idempotencyKey: string | null;
}

/** Validates one task from a request body. Returns an error message when invalid. */
function parseTaskInput(
  body: Record<string, unknown>
): { task: ValidTaskInput } | { error: string } {
  const assignedDate = String(body.assignedDate ?? "").trim();
  const designerId = String(body.designerId ?? "").trim();
  const title = String(body.title ?? "").trim();
  const description = String(body.description ?? "").trim();
  const priority = String(body.priority ?? "").trim() as TaskPriority;
  const isCompleted = Boolean(body.isCompleted);
  const rawCompletedAt = isCompleted ? String(body.completedAt ?? "").trim() : "";
  const itemCount = "itemCount" in body ? parseItemCount(body.itemCount) : 1;
  const workSource = "workSource" in body ? body.workSource : "inhouse";
  const dueDate = String(body.dueDate ?? "").trim();
  const rawDueTime = String(body.dueTime ?? "").trim();
  const dueTime = rawDueTime ? parseTimeString(rawDueTime) : null;
  const idempotencyKey =
    typeof body.idempotencyKey === "string" &&
    UUID_REGEX.test(body.idempotencyKey.trim())
      ? body.idempotencyKey.trim()
      : null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(assignedDate)) {
    return { error: "Please select a valid assignment date (YYYY-MM-DD)." };
  }
  // An empty or missing designer saves the task as unassigned.
  if (designerId && !UUID_REGEX.test(designerId)) {
    return { error: "Please select a valid team member." };
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return { error: `Work title must be at most ${MAX_TITLE_LENGTH} characters.` };
  }
  if (!title && !description) {
    return { error: "Work title is required." };
  }
  if (!TASK_PRIORITIES.includes(priority)) {
    return { error: "Work priority must be Major, Complex, Standard, or Routine." };
  }
  if (itemCount === null) {
    return {
      error: `Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.`,
    };
  }
  if (!isWorkSource(workSource)) {
    return { error: "Work type must be In-house or Outsource." };
  }
  // An empty or missing due date means the task has no deadline.
  if (dueDate && !isDateString(dueDate)) {
    return { error: "Please select a valid due date (YYYY-MM-DD)." };
  }
  if (dueDate && dueDate < assignedDate) {
    return { error: "Due date cannot be before the assignment date." };
  }
  if (rawDueTime && !dueTime) {
    return { error: "Please select a valid due time (HH:MM)." };
  }
  const completedAt = parseCompletedAt(rawCompletedAt);
  if (rawCompletedAt && !completedAt) {
    return { error: "The completed date can't be in the future." };
  }
  if (dueTime && !dueDate) {
    return { error: "Set a due date before adding a due time." };
  }

  return {
    task: {
      assignedDate,
      designerId,
      title,
      description,
      priority,
      itemCount,
      workSource,
      dueDate: dueDate || null,
      dueTime,
      syncToErp: body.syncToErp === true,
      isCompleted,
      completedAt,
      idempotencyKey,
    },
  };
}


/**
 * Creates tasks. Accepts either a single task object, answered with `{ task }`,
 * or `{ tasks: [...] }` (up to MAX_BULK_TASKS), answered with `{ tasks }` in the
 * same order. A bulk insert is all-or-nothing. Tasks whose idempotency key was
 * already saved are returned as-is instead of being inserted again.
 */
export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const isBulk = Array.isArray(body.tasks);
  const rawTasks: unknown[] = isBulk ? (body.tasks as unknown[]) : [body];

  if (rawTasks.length === 0) {
    return NextResponse.json({ error: "Add at least one task." }, { status: 400 });
  }
  if (rawTasks.length > MAX_BULK_TASKS) {
    return NextResponse.json(
      { error: `You can add at most ${MAX_BULK_TASKS} tasks at once.` },
      { status: 400 }
    );
  }

  const inputs: ValidTaskInput[] = [];
  for (let i = 0; i < rawTasks.length; i += 1) {
    const raw = rawTasks[i];
    const parsed =
      raw && typeof raw === "object"
        ? parseTaskInput(raw as Record<string, unknown>)
        : { error: "Invalid task." };
    if ("error" in parsed) {
      return NextResponse.json(
        { error: isBulk ? `Task ${i + 1}: ${parsed.error}` : parsed.error },
        { status: 400 }
      );
    }
    inputs.push(parsed.task);
  }

  const keys = inputs
    .map((t) => t.idempotencyKey)
    .filter((k): k is string => k !== null);
  if (new Set(keys).size !== keys.length) {
    return NextResponse.json(
      { error: "Each task needs its own submission key." },
      { status: 400 }
    );
  }

  // Deduplicate tasks whose client submission key was already saved (a retry).
  const existingByKey = new Map<string, TaskItem>();
  if (keys.length > 0) {
    const { data: existing, error: existingError } = await auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .in("external_idempotency_key", keys);
    if (existingError) {
      return NextResponse.json({ error: existingError.message }, { status: 500 });
    }
    for (const task of (existing ?? []) as TaskItem[]) {
      existingByKey.set(task.external_idempotency_key, task);
    }
  }

  const toInsert = inputs.filter(
    (t) => !t.idempotencyKey || !existingByKey.has(t.idempotencyKey)
  );
  const now = new Date().toISOString();
  const insertedTasks: TaskItem[] = [];

  if (toInsert.length > 0) {
    const insertPayload = toInsert.map((t) => ({
      assigned_date: t.assignedDate,
      designer_id: t.designerId || null,
      description: t.description,
      priority: t.priority,
      // Only sent when not the default, so task creation keeps working before
      // migrations 0004 / 0006 / 0008 / 0009 / 0011 are applied.
      ...(t.title ? { title: t.title } : {}),
      ...(t.itemCount !== 1 ? { item_count: t.itemCount } : {}),
      ...(t.workSource !== "inhouse" ? { work_source: t.workSource } : {}),
      ...(t.dueDate ? { due_date: t.dueDate } : {}),
      ...(t.dueTime ? { due_time: t.dueTime } : {}),
      ...(t.syncToErp ? { sync_to_erp: true } : {}),
      is_completed: t.isCompleted,
      completed_at: t.isCompleted ? t.completedAt ?? now : null,
      created_by: auth.userId,
      ...(t.idempotencyKey ? { external_idempotency_key: t.idempotencyKey } : {}),
    }));

    const { data: inserted, error: insertError } = await auth.supabase
      .from("tasks")
      .insert(insertPayload)
      .select(TASK_SELECT);

    if (insertError || !inserted) {
      return NextResponse.json(
        { error: insertError?.message || "Failed to save tasks." },
        { status: 500 }
      );
    }
    insertedTasks.push(...(inserted as TaskItem[]));
  }

  // Send newly created tasks to the ERP, one at a time. Unassigned ones wait
  // until a designer is assigned (see PATCH).
  const toSync = insertedTasks.filter((t) => t.sync_to_erp && t.designer_id);
  if (toSync.length > 0) {
    // One time limit for all: tasks it doesn't reach are left ready to send.
    const deadline = erpDeadline(Date.now());
    for (const task of toSync) {
      if (!hasTimeToSend(deadline)) break;
      await syncTaskToErp(auth.supabase, task.id, auth.manager, { deadline });
    }
    const { data: refreshed } = await auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .in(
        "id",
        toSync.map((t) => t.id)
      );
    const byId = new Map(((refreshed ?? []) as TaskItem[]).map((t) => [t.id, t]));
    for (let i = 0; i < insertedTasks.length; i += 1) {
      insertedTasks[i] = byId.get(insertedTasks[i].id) ?? insertedTasks[i];
    }
  }

  // Return tasks in the order they were sent: matched by submission key, and
  // otherwise (tasks sent without a key) by insert order.
  const insertedByKey = new Map<string, TaskItem>();
  for (const task of insertedTasks) {
    insertedByKey.set(task.external_idempotency_key, task);
  }
  const unkeyed = insertedTasks.filter(
    (task) => !keys.includes(task.external_idempotency_key)
  );
  let unkeyedIndex = 0;
  const result = inputs.map((t) => {
    if (t.idempotencyKey) {
      return existingByKey.get(t.idempotencyKey) ?? insertedByKey.get(t.idempotencyKey);
    }
    return unkeyed[unkeyedIndex++];
  });

  const status = toInsert.length > 0 ? 201 : 200;
  return NextResponse.json(isBulk ? { tasks: result } : { task: result[0] }, {
    status,
  });
}
