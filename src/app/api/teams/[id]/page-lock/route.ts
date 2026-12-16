import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";

/** Owner only: removes a team's page code when its lead has forgotten it. */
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
  // The database function checks that the caller is the owner.
  const { error } = await auth.supabase.rpc("clear_team_page_lock", { p_team_id: id });
  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: error.code === "42501" ? 403 : 500 }
    );
  }
  return NextResponse.json({ cleared: true });
}
