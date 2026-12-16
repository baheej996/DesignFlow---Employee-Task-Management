import { NextResponse } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { loadErpAccount } from "@/lib/integrations/vandmark/account";
import {
  checkErpLogin,
  listErpEmployees,
  type ErpAccount,
  type ErpEmployee,
} from "@/lib/integrations/vandmark/erp-client";

export const maxDuration = 60;

/**
 * Checks the lead's own ERP connection: signs in and loads the employee list used to link
 * team members. Read-only: nothing is created or changed on the ERP.
 */
export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let account: ErpAccount | null = null;
  let loginError: string | null = null;
  try {
    account = await loadErpAccount(auth.supabase, auth.manager);
  } catch (err) {
    loginError = err instanceof Error ? err.message : "Could not load your ERP login.";
  }
  if (!account) {
    return NextResponse.json({
      configured: false,
      connected: false,
      employees: [],
      username: null,
      saved: false,
      error: loginError,
    });
  }
  // The lead's own username, so they can see which account is in use.
  const login = { configured: true, username: account.username, saved: account.saved };

  try {
    await checkErpLogin(account);
  } catch (err) {
    return NextResponse.json({
      ...login,
      connected: false,
      employees: [],
      error: err instanceof Error ? err.message : "ERP login failed.",
    });
  }

  let employees: ErpEmployee[] = [];
  let employeesError: string | null = null;
  try {
    employees = await listErpEmployees(account);
  } catch (err) {
    employeesError = err instanceof Error ? err.message : "Could not load ERP employees.";
  }

  return NextResponse.json({
    ...login,
    connected: true,
    employees,
    error: employeesError,
  });
}
