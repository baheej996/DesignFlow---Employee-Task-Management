"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authErrorMessage } from "@/lib/auth/error-message";
import { createClient } from "@/lib/supabase/server";

export type ResetState = {
  error?: string;
  /** The link was bad or used up, so trying again can't help. */
  linkFailed?: boolean;
  /** Account the link already signed in, when only the new password was refused. */
  verifiedUserId?: string;
};

/**
 * Uses the emailed link and sets the new password in one step, so a mail scanner
 * that merely opens the link can't use it up.
 */
export async function resetPasswordAction(
  prev: ResetState,
  formData: FormData
): Promise<ResetState> {
  const password = String(formData.get("password") ?? "");
  const keep = { verifiedUserId: prev.verifiedUserId };
  if (password.length < 8) {
    return { ...keep, error: "Password must be at least 8 characters long." };
  }
  if (password !== String(formData.get("confirm") ?? "")) {
    return { ...keep, error: "The two passwords don't match." };
  }

  const supabase = await createClient();
  let userId: string | undefined;

  // The link works once. On a second try, continue only as the account it signed in,
  // never as whoever else might be using this browser.
  if (prev.verifiedUserId) {
    const { data } = await supabase.auth.getClaims();
    if (data?.claims?.sub === prev.verifiedUserId) userId = prev.verifiedUserId;
  } else {
    const { data, error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: String(formData.get("token_hash") ?? ""),
    });
    if (error && error.status !== 403) return { error: authErrorMessage(error) };
    userId = data.user?.id;
  }
  if (!userId) return { linkFailed: true };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { verifiedUserId: userId, error: authErrorMessage(error) };

  // Anyone still signed in with the old password has to sign in again.
  await supabase.auth.signOut({ scope: "others" });
  revalidatePath("/", "layout");
  redirect("/");
}
