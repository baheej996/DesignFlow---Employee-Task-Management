import { NextResponse } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { requireErpAccount } from "@/lib/integrations/vandmark/account";
import { ErpError, listMyPendingRequests } from "@/lib/integrations/vandmark/erp-client";
import { requestDbError } from "@/lib/integrations/vandmark/requests";

export const maxDuration = 60;

/**
 * Task requests waiting for approval on the ERP. Requests already approved in
 * DesignFlow are left out: their task shows its own ERP status and retry.
 */
export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  try {
    const account = await requireErpAccount(auth.supabase, auth.manager);
    const requests = await listMyPendingRequests(account);
    if (requests.length === 0) return NextResponse.json({ requests });

    const { data, error } = await auth.supabase
      .from("tasks")
      .select("erp_request_id")
      .in(
        "erp_request_id",
        requests.map((r) => r.id)
      );
    if (error) {
      return NextResponse.json({ error: requestDbError(error) }, { status: 500 });
    }
    const handled = new Set((data ?? []).map((t) => t.erp_request_id as string));
    return NextResponse.json({ requests: requests.filter((r) => !handled.has(r.id)) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not load ERP requests." },
      { status: err instanceof ErpError && err.httpStatus === 503 ? 503 : 502 }
    );
  }
}
