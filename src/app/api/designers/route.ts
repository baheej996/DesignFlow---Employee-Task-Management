import { NextResponse, type NextRequest } from "next/server";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { COLOR_TOKENS, type ColorToken } from "@/lib/types";

export async function GET() {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  const { data, error } = await auth.supabase
    .from("designers")
    .select("*")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ designers: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await getAuthorizedManager();
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.reason === "unauthenticated" ? "Unauthorized" : "Forbidden" },
      { status: auth.reason === "unauthenticated" ? 401 : 403 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const name = String(body.name ?? "").trim();
  const role = String(body.role ?? "Team Member").trim() || "Team Member";
  const email = body.email ? String(body.email).trim() : null;
  const colorToken = COLOR_TOKENS.includes(body.colorToken as ColorToken)
    ? (body.colorToken as ColorToken)
    : "indigo";

  if (!name) {
    return NextResponse.json(
      { error: "Team member name is required." },
      { status: 400 }
    );
  }

  const { data, error } = await auth.supabase
    .from("designers")
    .insert({
      name,
      role,
      email,
      color_token: colorToken,
      is_active: true,
    })
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ designer: data }, { status: 201 });
}
