"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  PAGE_LOCK_COOKIE,
  getPageLockState,
  pageLockCookieOptions,
  safeNextPath,
} from "@/lib/page-lock";

export type UnlockState = { error?: string };
export type SetCodeState = { error?: string; saved?: boolean };

export async function unlockAction(
  _prev: UnlockState,
  formData: FormData
): Promise<UnlockState> {
  const code = String(formData.get("code") ?? "").trim();
  const next = safeNextPath(formData.get("next"));

  const auth = await getAuthorizedManager();
  if (!auth.authorized) return { error: "Please sign in again." };

  const { data: token, error } = await auth.supabase.rpc("unlock_pages", { p_code: code });
  if (error) return { error: "Could not check the code. Please try again." };
  if (!token) {
    // Slow down guessing.
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return { error: "Wrong code. Please try again." };
  }

  (await cookies()).set(PAGE_LOCK_COOKIE, String(token), pageLockCookieOptions());
  redirect(next);
}

export async function lockPagesAction() {
  const cookieStore = await cookies();
  cookieStore.delete(PAGE_LOCK_COOKIE);
  redirect("/");
}

/** Sets or changes the code for the signed-in lead's own team. */
export async function setPageCodeAction(
  _prev: SetCodeState,
  formData: FormData
): Promise<SetCodeState> {
  const code = String(formData.get("code") ?? "").trim();
  if (!/^\d{6,12}$/.test(code)) return { error: "The code must be 6 to 12 digits." };

  const auth = await getAuthorizedManager();
  if (!auth.authorized) return { error: "Please sign in again." };

  // Changing an existing code needs the pages to be unlocked first.
  const cookieStore = await cookies();
  const state = await getPageLockState(
    auth.supabase,
    cookieStore.get(PAGE_LOCK_COOKIE)?.value
  );
  if (state === "locked") return { error: "Unlock the pages with the current code first." };

  const { error } = await auth.supabase.rpc("set_page_lock_code", { p_code: code });
  if (error) return { error: error.message };

  // Keep this lead unlocked; every other session needs the new code.
  const { data: token } = await auth.supabase.rpc("unlock_pages", { p_code: code });
  if (token) cookieStore.set(PAGE_LOCK_COOKIE, String(token), pageLockCookieOptions());
  return { saved: true };
}
