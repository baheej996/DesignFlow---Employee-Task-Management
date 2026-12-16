import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { Designer, ManagerProfile } from "@/lib/types";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export type ManagerAuthResult =
  | {
      authorized: true;
      userId: string;
      email: string;
      manager: ManagerProfile;
      teamName: string;
      supabase: ServerSupabase;
    }
  | {
      /** Signed in as a designer (email matches an active designer profile): read-only self-view. */
      authorized: false;
      reason: "designer";
      userId: string;
      email: string;
      designer: Designer;
      supabase: ServerSupabase;
    }
  | {
      authorized: false;
      reason:
        | "not_configured"
        | "unauthenticated"
        | "pending_approval"
        | "missing_profile";
      userId?: string;
      email?: string;
    };

/**
 * RLS (migration 0005) only lets a non-manager read the designer row whose
 * email matches their confirmed sign-in email, so any row returned is theirs.
 */
async function findOwnDesigner(
  supabase: ServerSupabase
): Promise<Designer | null> {
  // Only called for users who are not active managers, so RLS restricts this
  // to at most the caller's own designer row.
  const { data, error } = await supabase
    .from("designers")
    .select("*")
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (error || !data) return null;
  return data as Designer;
}

export async function getAuthorizedManager(): Promise<ManagerAuthResult> {
  if (!getSupabaseEnv().isConfigured) {
    return { authorized: false, reason: "not_configured" };
  }

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  const claims = claimsData?.claims;
  if (claimsError || !claims?.sub) {
    return { authorized: false, reason: "unauthenticated" };
  }

  const userId = claims.sub as string;
  const email = (claims.email as string | undefined) ?? "";

  const { data: manager, error: managerError } = await supabase
    .from("managers")
    .select("user_id, email, full_name, is_active, team_id, is_owner, created_at, team:teams ( name )")
    .eq("user_id", userId)
    .maybeSingle();

  if (managerError || !manager || !manager.is_active) {
    const designer = await findOwnDesigner(supabase);
    if (designer) {
      return {
        authorized: false,
        reason: "designer",
        userId,
        email,
        designer,
        supabase,
      };
    }
  }

  if (managerError || !manager) {
    return {
      authorized: false,
      reason: "missing_profile",
      userId,
      email,
    };
  }

  if (!manager.is_active || !manager.team_id) {
    return {
      authorized: false,
      reason: "pending_approval",
      userId,
      email,
    };
  }

  const { team, ...profile } = manager;
  return {
    authorized: true,
    userId,
    email,
    manager: profile as ManagerProfile,
    teamName: (team as unknown as { name: string } | null)?.name ?? "My Team",
    supabase,
  };
}
