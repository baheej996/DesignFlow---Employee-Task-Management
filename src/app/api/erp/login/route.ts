import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { canSaveErpLogin, saveErpAccount } from "@/lib/integrations/vandmark/account";
import { checkErpLogin, type ErpAccount } from "@/lib/integrations/vandmark/erp-client";

export const maxDuration = 60;

function fail(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

/** Saves the signed-in lead's own ERP login, after the ERP has accepted it. */
export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return auth.reason === "unauthenticated" ? fail("Unauthorized", 401) : fail("Forbidden", 403);
  }
  if (!canSaveErpLogin()) {
    return fail("Saving ERP logins is not set up on this site yet. Please tell the owner.", 503);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return fail("Invalid JSON payload.", 400);
  }
  const username = typeof body.username === "string" ? body.username.trim() : "";
  // Passwords may start or end with a space, so it is not trimmed.
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return fail("Enter your ERP username and password.", 400);
  if (username.length > 200 || password.length > 200) return fail("That login is too long.", 400);

  const account: ErpAccount = { username, password, saved: true };
  try {
    await checkErpLogin(account);
    await saveErpAccount(auth.supabase, auth.manager, account);
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Could not check the ERP login.", 502);
  }
  return NextResponse.json({ saved: true });
}

/** Removes the signed-in lead's saved ERP login. */
export async function DELETE() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return auth.reason === "unauthenticated" ? fail("Unauthorized", 401) : fail("Forbidden", 403);
  }
  const { error } = await auth.supabase
    .from("erp_logins")
    .delete()
    .eq("user_id", auth.manager.user_id);
  if (error) return fail(error.message, 500);
  return NextResponse.json({ removed: true });
}
