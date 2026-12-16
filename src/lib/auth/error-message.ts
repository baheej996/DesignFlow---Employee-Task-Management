/** Plain-English text for the Supabase sign-in errors people actually run into. */
export function authErrorMessage(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "over_email_send_rate_limit":
      return "Too many emails were sent recently. Please wait an hour and try again, or tell the owner.";
    case "email_address_not_authorized":
      return "The site can't send emails to this address yet. Please tell the owner.";
    case "email_not_confirmed":
      return "Your email isn't confirmed yet. Open the confirmation email we sent you, then sign in.";
    case "invalid_credentials":
      return "The email or password is wrong.";
    case "same_password":
      return "That is your current password. Choose a different one.";
    default:
      return error.message;
  }
}
