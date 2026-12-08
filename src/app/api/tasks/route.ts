import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { syncNewTaskToCompanySite } from "@/lib/integrations/company-site/sync-service";
import {
  MAX_ITEM_COUNT,
  TASK_PRIORITIES,
  parseItemCount,
  type TaskPriority,
} from "@/lib/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const { data, error } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .order("assigned_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ tasks: data ?? [] });
}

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

  const assignedDate = String(body.assignedDate ?? "").trim();
  const designerId = String(body.designerId ?? "").trim();
  const description = String(body.description ?? "").trim();
  const priority = String(body.priority ?? "").trim() as TaskPriority;
  const isCompleted = Boolean(body.isCompleted);
  const itemCount = "itemCount" in body ? parseItemCount(body.itemCount) : 1;
  const clientIdempotencyKey =
    typeof body.idempotencyKey === "string" &&
    UUID_REGEX.test(body.idempotencyKey.trim())
      ? body.idempotencyKey.trim()
      : null;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(assignedDate)) {
    return NextResponse.json(
      { error: "Please select a valid assignment date (YYYY-MM-DD)." },
      { status: 400 }
    );
  }

  if (!UUID_REGEX.test(designerId)) {
    return NextResponse.json(
      { error: "Please select a valid designer." },
      { status: 400 }
    );
  }

  if (!description) {
    return NextResponse.json(
      { error: "Work description is required." },
      { status: 400 }
    );
  }

  if (!TASK_PRIORITIES.includes(priority)) {
    return NextResponse.json(
      { error: "Work priority must be Major, Complex, Standard, or Routine." },
      { status: 400 }
    );
  }

  if (itemCount === null) {
    return NextResponse.json(
      { error: `Item count must be a whole number between 1 and ${MAX_ITEM_COUNT}.` },
      { status: 400 }
    );
  }

  // Deduplicate if the same client submission key is retried
  if (clientIdempotencyKey) {
    const { data: existingTask } = await auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .eq("external_idempotency_key", clientIdempotencyKey)
      .maybeSingle();

    if (existingTask) {
      return NextResponse.json({
        task: existingTask,
        integrationResult: {
          status:
            existingTask.external_sync_status === "synced"
              ? "already_synced"
              : existingTask.external_sync_status,
          externalTaskId: existingTask.external_task_id,
          message:
            existingTask.external_sync_status === "synced"
              ? "Task already saved and created on existing company website (duplicate prevented)."
              : existingTask.external_sync_error ||
                "Duplicate submission prevented.",
        },
      });
    }
  }

  const insertPayload = {
    assigned_date: assignedDate,
    designer_id: designerId,
    description,
    priority,
    // Only sent when not the default, so task creation keeps working before migration 0004.
    ...(itemCount !== 1 ? { item_count: itemCount } : {}),
    is_completed: isCompleted,
    completed_at: isCompleted ? new Date().toISOString() : null,
    created_by: auth.userId,
    ...(clientIdempotencyKey
      ? { external_idempotency_key: clientIdempotencyKey }
      : {}),
  };

  const { data: inserted, error: insertError } = await auth.supabase
    .from("tasks")
    .insert(insertPayload)
    .select("id")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message || "Failed to save task." },
      { status: 500 }
    );
  }

  // Create-only integration with the existing company website
  const integrationResult = await syncNewTaskToCompanySite({
    supabase: auth.supabase,
    taskId: inserted.id,
  });

  const { data: hydratedTask, error: fetchError } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", inserted.id)
    .single();

  if (fetchError || !hydratedTask) {
    return NextResponse.json(
      { error: fetchError?.message || "Task saved but failed to reload." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      task: hydratedTask,
      integrationResult,
    },
    { status: 201 }
  );
}
