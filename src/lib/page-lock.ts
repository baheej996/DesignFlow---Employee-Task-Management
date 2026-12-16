// Each team's own code guards every page except the everyday task pages.
// The code is checked in the database (migration 0014), which stores only a hash;
// entering it returns a token tied to this user, kept in an httpOnly cookie.
// Server only: never import this file from client components.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isLockedPath } from "./page-lock-paths";

export { isLockedPath };

export const PAGE_LOCK_COOKIE = "df_page_unlock";
const PAGE_LOCK_MAX_AGE = 60 * 60 * 12; // stay unlocked for 12 hours

/** "none" when the team has no code. An error counts as locked. */
export async function getPageLockState(
  supabase: SupabaseClient,
  token: string | undefined
): Promise<"none" | "locked" | "unlocked"> {
  const { data, error } = await supabase.rpc("page_lock_state", { p_token: token ?? null });
  return !error && (data === "none" || data === "unlocked") ? data : "locked";
}

export function pageLockCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: PAGE_LOCK_MAX_AGE,
  };
}

export function safeNextPath(next: unknown) {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//")) {
    return "/team";
  }
  return isLockedPath(next.split("?")[0]) ? next : "/team";
}
