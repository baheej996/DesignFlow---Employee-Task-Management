import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Owner only: approves a lead into a team, moves them, or removes their access.
 * Body: { userId, isActive, teamId }; teamId is required when isActive is true.
 */
export async function PATCH(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }
  if (!auth.manager.is_owner) {
    return NextResponse.json({ error: "Only the owner can manage leads." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const userId = String(body.userId ?? "").trim();
  const isActive = body.isActive === true;
  const teamId = String(body.teamId ?? "").trim();

  if (!UUID_REGEX.test(userId)) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }
  if (userId === auth.userId) {
    return NextResponse.json(
      { error: "You cannot change your own access." },
      { status: 400 }
    );
  }
  if (isActive && !UUID_REGEX.test(teamId)) {
    return NextResponse.json({ error: "Choose a team for this lead." }, { status: 400 });
  }

  const { data, error } = await auth.supabase
    .from("managers")
    .update(isActive ? { is_active: true, team_id: teamId } : { is_active: false })
    .eq("user_id", userId)
    .select("user_id, email, full_name, is_active, team_id, is_owner, created_at")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ manager: data });
}
