import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  ErpError,
  isErpConfigured,
  rejectErpTaskRequest,
  requireMyPendingRequest,
} from "@/lib/integrations/vandmark/erp-client";
import { isErpRequestId, requestDbError } from "@/lib/integrations/vandmark/requests";

export const maxDuration = 60;

/** Rejects a task request on the ERP. */
export async function POST(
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
  if (!isErpConfigured(auth.manager)) {
    return NextResponse.json(
      { error: "ERP login is not set up for your team yet." },
      { status: 503 }
    );
  }
  const { id } = await context.params;
  if (!isErpRequestId(id)) {
    return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  }

  const { data: existing, error } = await auth.supabase
    .from("tasks")
    .select("id")
    .eq("erp_request_id", id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ error: requestDbError(error) }, { status: 500 });
  }
  if (existing) {
    return NextResponse.json(
      { error: "This request was already approved in DesignFlow." },
      { status: 409 }
    );
  }

  try {
    await requireMyPendingRequest(id);
    await rejectErpTaskRequest(id);
    return NextResponse.json({ rejected: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not reject the request." },
      { status: err instanceof ErpError && err.httpStatus === 409 ? 409 : 502 }
    );
  }
}
