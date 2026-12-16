import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** The signed-in owner, or the response to send instead. */
async function requireOwner() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return auth.reason === "unauthenticated" ? fail("Unauthorized", 401) : fail("Forbidden", 403);
  }
  return auth.manager.is_owner ? auth : fail("Only the owner can invite team leads.", 403);
}

/** Creates a private sign-up link for a new lead. Body: { fullName, email, teamId } */
export async function POST(request: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON payload.", 400);
  }
  const teamId = String(body.teamId ?? "");
  if (!UUID_REGEX.test(teamId)) return fail("Choose a team.", 400);

  const { data: id, error } = await auth.supabase.rpc("create_lead_invite", {
    p_full_name: String(body.fullName ?? ""),
    p_email: String(body.email ?? ""),
    p_team_id: teamId,
  });
  if (error) return fail(error.message, error.code === "22023" ? 400 : 500);

  const { data: invite, error: loadError } = await auth.supabase
    .from("lead_invites")
    .select("id, token, email, full_name, team_id, expires_at")
    .eq("id", id as string)
    .single();
  if (loadError) return fail(loadError.message, 500);
  return NextResponse.json({ invite }, { status: 201 });
}

/** Cancels an invitation, so its link stops working: ?id=... */
export async function DELETE(request: NextRequest) {
  const auth = await requireOwner();
  if (auth instanceof NextResponse) return auth;

  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_REGEX.test(id)) return fail("Invalid invitation.", 400);
  const { error } = await auth.supabase.from("lead_invites").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return NextResponse.json({ cancelled: true });
}
