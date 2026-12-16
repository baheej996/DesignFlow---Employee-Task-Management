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
