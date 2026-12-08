import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { syncNewTaskToCompanySite } from "@/lib/integrations/company-site/sync-service";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

  const taskId = String(body.taskId ?? "").trim();
  if (!UUID_REGEX.test(taskId)) {
    return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
  }

  const integrationResult = await syncNewTaskToCompanySite({
    supabase: auth.supabase,
    taskId,
  });

  const { data: task } = await auth.supabase
    .from("tasks")
    .select(TASK_SELECT)
    .eq("id", taskId)
    .single();

  return NextResponse.json({
    integrationResult,
    task,
  });
}
