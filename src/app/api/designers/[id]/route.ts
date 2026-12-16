import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { COLOR_TOKENS, type ColorToken } from "@/lib/types";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(
  request: NextRequest,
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
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid team member ID." }, { status: 400 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const updates: Record<string, unknown> = {};

  if ("name" in body) {
    const name = String(body.name ?? "").trim();
    if (!name) {
      return NextResponse.json(
        { error: "Team member name cannot be empty." },
        { status: 400 }
      );
    }
    updates.name = name;
  }

  if ("role" in body) {
    updates.role = String(body.role ?? "Team Member").trim() || "Team Member";
  }

  if ("email" in body) {
    updates.email = body.email ? String(body.email).trim() : null;
  }

  if ("colorToken" in body && COLOR_TOKENS.includes(body.colorToken as ColorToken)) {
    updates.color_token = body.colorToken;
  }

  if ("isActive" in body) {
    updates.is_active = Boolean(body.isActive);
  }

  // Link to the ERP employee this designer is assigned as; null unlinks.
  if ("erpEmployeeId" in body) {
    const erpEmployeeId = String(body.erpEmployeeId ?? "").trim();
    if (erpEmployeeId && !/^[\w-]{1,64}$/.test(erpEmployeeId)) {
      return NextResponse.json({ error: "Invalid ERP employee." }, { status: 400 });
    }
    updates.erp_employee_id = erpEmployeeId || null;
    updates.erp_employee_name = erpEmployeeId
      ? String(body.erpEmployeeName ?? "").trim().slice(0, 200) || null
      : null;
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json(
      { error: "No valid fields provided." },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase
    .from("designers")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ designer: data });
}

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
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid team member ID." }, { status: 400 });
  }

  const { error } = await auth.supabase.from("designers").delete().eq("id", id);

  if (error) {
    // Foreign key restrict when tasks still reference this designer
    if (error.code === "23503" || error.code === "23001") {
      return NextResponse.json(
        {
          error:
            "This team member has assigned tasks. Reassign their tasks first or deactivate them instead of deleting.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
