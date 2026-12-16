import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { markTaskAlreadyOnErp, syncTaskToErp } from "@/lib/integrations/vandmark/sync";

export const maxDuration = 60;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Sends (or retries sending) one task to the ERP. A task the ERP may already
 * have is sent only with { action: "send_again" }, after the lead has checked;
 * { action: "already_there" } records that it was found there instead.
 */
export async function POST(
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

  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  const outcome =
    body?.action === "already_there"
      ? await markTaskAlreadyOnErp(auth.supabase, id)
      : await syncTaskToErp(auth.supabase, id, auth.manager, {
          confirmedMissing: body?.action === "send_again",
        });
  const { data: task } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", id)
    .single();

  return NextResponse.json({ outcome, task });
}
