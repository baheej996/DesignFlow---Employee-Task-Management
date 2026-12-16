"use server";

import { authErrorMessage } from "@/lib/auth/error-message";
import { createClient } from "@/lib/supabase/server";

export type ForgotState = { error?: string; sent?: boolean };

/**
 * Emails a reset link. The Supabase "Reset password" email template must link to
 * {{ .SiteURL }}/reset-password?token_hash={{ .TokenHash }}
 */
export async function forgotPasswordAction(
  _prev: ForgotState,
  formData: FormData
): Promise<ForgotState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return { error: "Enter your email." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) return { error: authErrorMessage(error) };
  // Supabase reports success for unknown addresses too, and so does the page.
  return { sent: true };
}
