import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Owner only: creates a team ({ name }) or renames one ({ id, name }). */
export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }
  if (!auth.manager.is_owner) {
    return NextResponse.json({ error: "Only the owner can manage teams." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const id = String(body.id ?? "").trim();
  const name = String(body.name ?? "").trim();
  if (id && !UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid team ID." }, { status: 400 });
  }
  if (!name || name.length > 80) {
    return NextResponse.json(
      { error: "Enter a team name of up to 80 characters." },
      { status: 400 }
    );
  }

  const teams = auth.supabase.from("teams");
  const { data, error } = await (id
    ? teams.update({ name }).eq("id", id)
    : teams.insert({ name })
  )
    .select("id, name, created_at")
    .single();

  if (error) {
    return error.code === "23505"
      ? NextResponse.json({ error: "A team with this name already exists." }, { status: 409 })
      : NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ team: data }, { status: id ? 200 : 201 });
}

const DELETE_REFUSALS: Record<string, { status: number; error: string }> = {
  not_found: { status: 404, error: "This team no longer exists." },
  has_lead: {
    status: 409,
    error: "This team still has a lead. Move the lead to another team or remove their access first.",
  },
  has_invite: {
    status: 409,
    error: "Someone has been invited to lead this team. Cancel the invitation first.",
  },
  not_empty: {
    status: 409,
    error:
      "This team still has team members, tasks or reviews, so it can't be deleted. Only empty teams can be deleted.",
  },
};

/** Owner only: deletes an empty team (?id=<uuid>). */
export async function DELETE(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }
  if (!auth.manager.is_owner) {
    return NextResponse.json({ error: "Only the owner can manage teams." }, { status: 403 });
  }

  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Invalid team ID." }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc("delete_empty_team", { p_team_id: id });
  if (error) {
    // PGRST202: the function is missing because migration 0018 hasn't been run.
    return NextResponse.json(
      {
        error:
          error.code === "PGRST202"
            ? "Deleting teams isn't set up yet: run migration 0018 in Supabase."
            : error.message,
      },
      { status: 500 }
    );
  }
  const refusal = DELETE_REFUSALS[String(data)];
  if (refusal) {
    return NextResponse.json({ error: refusal.error }, { status: refusal.status });
  }
  return NextResponse.json({ deleted: true });
}
