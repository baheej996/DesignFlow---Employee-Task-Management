import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { syncTaskToErp } from "@/lib/integrations/vandmark/sync";

export const maxDuration = 30;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Sends (or retries sending) one task to the ERP. Never sends a task twice. */
export async function POST(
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

  const outcome = await syncTaskToErp(auth.supabase, id, auth.manager);
  const { data: task } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", id)
    .single();

  return NextResponse.json({ outcome, task });
}
