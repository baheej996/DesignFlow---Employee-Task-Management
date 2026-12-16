"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authErrorMessage } from "@/lib/auth/error-message";
import { createClient } from "@/lib/supabase/server";

export type JoinState = { error?: string };

/** Creates the invited lead's account. The email comes from the invitation, not the form. */
export async function joinAction(_prev: JoinState, formData: FormData): Promise<JoinState> {
  const token = String(formData.get("invite") ?? "");
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) return { error: "Password must be at least 8 characters long." };
  if (password !== String(formData.get("confirm") ?? "")) {
    return { error: "The two passwords don't match." };
  }

  const supabase = await createClient();
  // Signing up here would replace the session of whoever is using this browser.
  const { data: claims } = await supabase.auth.getClaims();
  if (claims?.claims) return { error: "Sign out of the other account first, then open the link again." };

  const { data, error: inviteError } = await supabase.rpc("get_lead_invite", { p_token: token });
  if (inviteError) return { error: "Could not check your invitation. Please try again." };
  const invite = (data as { email: string; full_name: string }[] | null)?.[0];
  if (!invite) return { error: "This link has expired or was already used. Ask for a new one." };

  const { data: signUp, error } = await supabase.auth.signUp({
    email: invite.email,
    password,
    options: { data: { full_name: invite.full_name, invite_token: token } },
  });
  // Supabase answers an existing address with an account that has no identities.
  if (error?.code === "user_already_exists" || signUp.user?.identities?.length === 0) {
    return {
      error: "This email already has an account, so the link can't be used. Please tell the owner.",
    };
  }
  if (error) return { error: authErrorMessage(error) };

  if (signUp.session) {
    revalidatePath("/", "layout");
    redirect("/");
  }
  // The invitation is used up now, so leave its page before it reloads as invalid.
  redirect("/join?created=1");
}
