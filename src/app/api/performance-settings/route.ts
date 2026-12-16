import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  isMissingReviewSchema,
  loadPerformanceSettings,
  MIGRATION_HINT,
} from "@/lib/reviews/server";
import { normalizeSettings } from "@/lib/reviews/scoring";

function unauthorized(reason: string) {
  return NextResponse.json(
    { error: reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
    { status: reason === "unauthenticated" ? 401 : 403 }
  );
}

export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

  const { settings, error } = await loadPerformanceSettings(auth.supabase);
  if (error) {
    return NextResponse.json({ error, settings }, { status: 503 });
  }
  return NextResponse.json({ settings });
}

function readNumber(
  body: Record<string, unknown>,
  key: string,
  { integer = false, max = 100000 }: { integer?: boolean; max?: number } = {}
): number | string {
  const raw = body[key];
  const n = typeof raw === "number" ? raw : Number(String(raw ?? "").trim());
  if (String(raw ?? "").trim() === "" || !Number.isFinite(n) || n < 0 || n > max) {
    return `${key.replace(/_/g, " ")} must be a number between 0 and ${max}.`;
  }
  if (integer && !Number.isInteger(n)) {
    return `${key.replace(/_/g, " ")} must be a whole number.`;
  }
  return Math.round(n * 100) / 100;
}

export async function PUT(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) return unauthorized(auth.reason);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const bonus = readNumber(body, "first_submission_bonus");
  const deduction = readNumber(body, "revision_deduction");
  const freeRevisions = readNumber(body, "free_revisions", {
    integer: true,
    max: 100,
  });
  const mode = body.deduction_mode === "escalating" ? "escalating" : "flat";

  let cap: number | string | null = null;
  const capRaw = body.max_deduction_per_task;
  if (capRaw !== null && capRaw !== undefined && String(capRaw).trim() !== "") {
    cap = readNumber(body, "max_deduction_per_task");
  }

  for (const value of [bonus, deduction, freeRevisions, cap]) {
    if (typeof value === "string") {
      return NextResponse.json({ error: value }, { status: 400 });
    }
  }

  const { data, error } = await auth.supabase
    .from("performance_settings")
    .upsert(
      {
        team_id: auth.manager.team_id,
        first_submission_bonus: bonus,
        revision_deduction: deduction,
        deduction_mode: mode,
        free_revisions: freeRevisions,
        max_deduction_per_task: cap,
        updated_by: auth.userId,
      },
      { onConflict: "team_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json(
      { error: isMissingReviewSchema(error) ? MIGRATION_HINT : error.message },
      { status: isMissingReviewSchema(error) ? 503 : 500 }
    );
  }

  return NextResponse.json({ settings: normalizeSettings(data) });
}
