import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  CRUD_MIGRATION_HINT,
  isMissingReviewSchema,
  loadTaskReviewBundle,
  MIGRATION_HINT,
  reviewRpcErrorStatus,
} from "@/lib/reviews/server";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_TEXT = 4000;

function unauthorized(reason: string) {
  return NextResponse.json(
    { error: reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
    { status: reason === "unauthenticated" ? 401 : 403 }
  );
}

/** Full review history + summary for one task. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  const bundle = await loadTaskReviewBundle(auth.supabase, id);
  if (!bundle.ok) {
    return NextResponse.json({ error: bundle.error }, { status: bundle.status });
  }

  return NextResponse.json({
    task: bundle.task,
    events: bundle.events,
    settings: bundle.settings,
  });
}

/**
 * Review workflow actions (Create + Undo).
 *
 * Body:
 *  { action: "submit", notes?: string, submittedAt?: ISO string }
 *  { action: "review", decision: "approved" | "revision_required", feedback?: string }
 *  { action: "reopen", reason: string }
 *  { action: "undo" }
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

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

  const action = String(body.action ?? "");
  const text = (key: string) => String(body[key] ?? "").trim().slice(0, MAX_TEXT);

  let rpc;
  let isCrudRpc = false;

  if (action === "submit") {
    let submittedAt: string | null = null;
    if (body.submittedAt) {
      const parsed = new Date(String(body.submittedAt));
      if (Number.isNaN(parsed.getTime())) {
        return NextResponse.json(
          { error: "Invalid submission date." },
          { status: 400 }
        );
      }
      submittedAt = parsed.toISOString();
    }
    rpc = auth.supabase.rpc("submit_task_work", {
      p_task_id: id,
      p_notes: text("notes") || null,
      p_submitted_at: submittedAt,
    });
  } else if (action === "review") {
    const decision = String(body.decision ?? "");
    if (decision !== "approved" && decision !== "revision_required") {
      return NextResponse.json(
        { error: "Choose Approve or Revision Required." },
        { status: 400 }
      );
    }
    const feedback = text("feedback");
    if (decision === "revision_required" && !feedback) {
      return NextResponse.json(
        { error: "Feedback is required when requesting a revision." },
        { status: 400 }
      );
    }
    rpc = auth.supabase.rpc("review_task", {
      p_task_id: id,
      p_decision: decision,
      p_feedback: feedback || null,
    });
  } else if (action === "reopen") {
    const reason = text("reason");
    if (!reason) {
      return NextResponse.json(
        { error: "Please give a reason for reopening this task." },
        { status: 400 }
      );
    }
    rpc = auth.supabase.rpc("reopen_task_review", {
      p_task_id: id,
      p_reason: reason,
    });
  } else if (action === "undo") {
    isCrudRpc = true;
    rpc = auth.supabase.rpc("undo_last_task_review_event", {
      p_task_id: id,
    });
  } else {
    return NextResponse.json({ error: "Unknown review action." }, { status: 400 });
  }

  const { data: rpcData, error } = await rpc;
  if (error) {
    const status = reviewRpcErrorStatus(error);
    const message = isMissingReviewSchema(error)
      ? isCrudRpc
        ? CRUD_MIGRATION_HINT
        : MIGRATION_HINT
      : error.code === "23505"
      ? "This review round was already recorded. Refresh to see the latest history."
      : error.message;
    return NextResponse.json({ error: message }, { status });
  }

  const bundle = await loadTaskReviewBundle(auth.supabase, id);
  if (!bundle.ok) {
    return NextResponse.json({ error: bundle.error }, { status: bundle.status });
  }

  return NextResponse.json({
    task: bundle.task,
    events: bundle.events,
    settings: bundle.settings,
    result: rpcData ?? null,
  });
}

/**
 * Update an existing review history record (feedback / notes, or submission timestamp).
 *
 * Body:
 *  { eventId: uuid, feedback?: string, submittedAt?: ISO string | null }
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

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

  const eventId = String(body.eventId ?? "").trim();
  if (!UUID_REGEX.test(eventId)) {
    return NextResponse.json({ error: "Invalid review event ID." }, { status: 400 });
  }

  const feedback = String(body.feedback ?? "").trim().slice(0, MAX_TEXT);

  let submittedAt: string | null = null;
  if (body.submittedAt !== undefined && body.submittedAt !== null && body.submittedAt !== "") {
    const parsed = new Date(String(body.submittedAt));
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json(
        { error: "Invalid submission date." },
        { status: 400 }
      );
    }
    submittedAt = parsed.toISOString();
  }

  const { error } = await auth.supabase.rpc("update_task_review_event", {
    p_task_id: id,
    p_event_id: eventId,
    p_feedback: feedback || null,
    p_submitted_at: submittedAt,
  });

  if (error) {
    const status = reviewRpcErrorStatus(error);
    const message = isMissingReviewSchema(error)
      ? CRUD_MIGRATION_HINT
      : error.message;
    return NextResponse.json({ error: message }, { status });
  }

  const bundle = await loadTaskReviewBundle(auth.supabase, id);
  if (!bundle.ok) {
    return NextResponse.json({ error: bundle.error }, { status: bundle.status });
  }

  return NextResponse.json({
    task: bundle.task,
    events: bundle.events,
    settings: bundle.settings,
  });
}

/**
 * Delete a specific review history record (and any later dependent records),
 * or undo the latest record when no eventId is supplied.
 *
 * Body or query param:
 *  { eventId?: uuid } or ?eventId=uuid
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

  const { id } = await context.params;
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  let eventId = request.nextUrl.searchParams.get("eventId")?.trim() || "";
  if (!eventId) {
    try {
      const body = (await request.json()) as Record<string, unknown>;
      if (body && typeof body.eventId === "string") {
        eventId = body.eventId.trim();
      }
    } catch {
      // Empty body is valid for undo-latest
    }
  }

  if (eventId && !UUID_REGEX.test(eventId)) {
    return NextResponse.json({ error: "Invalid review event ID." }, { status: 400 });
  }

  const { data: rpcData, error } = eventId
    ? await auth.supabase.rpc("delete_task_review_event", {
        p_task_id: id,
        p_event_id: eventId,
      })
    : await auth.supabase.rpc("undo_last_task_review_event", {
        p_task_id: id,
      });

  if (error) {
    const status = reviewRpcErrorStatus(error);
    const message = isMissingReviewSchema(error)
      ? CRUD_MIGRATION_HINT
      : error.message;
    return NextResponse.json({ error: message }, { status });
  }

  const bundle = await loadTaskReviewBundle(auth.supabase, id);
  if (!bundle.ok) {
    return NextResponse.json({ error: bundle.error }, { status: bundle.status });
  }

  return NextResponse.json({
    task: bundle.task,
    events: bundle.events,
    settings: bundle.settings,
    result: rpcData ?? null,
  });
}
