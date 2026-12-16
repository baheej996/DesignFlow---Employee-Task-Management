import { NextResponse } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";

/** How many tasks have no designer yet, for the sidebar badge. */
export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const { count, error } = await auth.supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .is("designer_id", null);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ count: count ?? 0 });
}
