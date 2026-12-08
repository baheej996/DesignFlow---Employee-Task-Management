import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { ManagerProfile } from "@/lib/types";

export type ManagerAuthResult =
  | {
      authorized: true;
      userId: string;
      email: string;
      manager: ManagerProfile;
      supabase: Awaited<ReturnType<typeof createClient>>;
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
    .select("user_id, email, full_name, is_active, created_at")
    .eq("user_id", userId)
    .maybeSingle();

  if (managerError || !manager) {
    return {
      authorized: false,
      reason: "missing_profile",
      userId,
      email,
    };
  }

  if (!manager.is_active) {
    return {
      authorized: false,
      reason: "pending_approval",
      userId,
      email,
    };
  }

  return {
    authorized: true,
    userId,
    email,
    manager: manager as ManagerProfile,
    supabase,
  };
}
