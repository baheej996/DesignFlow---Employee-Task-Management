import { NextResponse } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  checkErpLogin,
  isErpConfigured,
  listErpEmployees,
  type ErpEmployee,
} from "@/lib/integrations/vandmark/erp-client";

export const maxDuration = 30;

/**
 * Checks the ERP connection: signs in and loads the employee list used to link
 * designers. Read-only: nothing is created or changed on the ERP.
 */
export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  if (!isErpConfigured(auth.manager)) {
    return NextResponse.json({
      configured: false,
      connected: false,
      employees: [],
      error: "ERP login is not set up for your team yet.",
    });
  }

  try {
    await checkErpLogin();
  } catch (err) {
    return NextResponse.json({
      configured: true,
      connected: false,
      employees: [],
      error: err instanceof Error ? err.message : "ERP login failed.",
    });
  }

  let employees: ErpEmployee[] = [];
  let employeesError: string | null = null;
  try {
    employees = await listErpEmployees();
  } catch (err) {
    employeesError = err instanceof Error ? err.message : "Could not load ERP employees.";
  }

  return NextResponse.json({
    configured: true,
    connected: true,
    employees,
    error: employeesError,
  });
}
