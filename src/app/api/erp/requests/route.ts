import { NextResponse } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  isErpConfigured,
  listMyPendingRequests,
} from "@/lib/integrations/vandmark/erp-client";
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
  if (!isErpConfigured(auth.manager)) {
    return NextResponse.json({ error: "ERP login is not set up for your team yet." }, { status: 503 });
  }

  try {
    const requests = await listMyPendingRequests();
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
      { status: 502 }
    );
  }
}
