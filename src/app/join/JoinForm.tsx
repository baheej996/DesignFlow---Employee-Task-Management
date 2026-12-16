"use client";

import { useActionState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";
import { joinAction, type JoinState } from "./actions";

const initialState: JoinState = {};
const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 read-only:bg-slate-50 read-only:text-slate-600";
const labelClass = "block text-xs font-medium text-slate-700 mb-1.5";

export function JoinForm({ invite, email }: { invite: string; email: string }) {
  const [state, formAction, pending] = useActionState(joinAction, initialState);

  if (state.confirmEmail) {
    return (
      <p
        role="status"
        className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
        <span>
          Your account is ready. Open the email we sent to {email} to confirm your address, then
          sign in.
        </span>
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{state.error}</span>
        </p>
      ) : null}
      <input type="hidden" name="invite" value={invite} />
      <div>
        <label htmlFor="join-email" className={labelClass}>
          Your email
        </label>
        <input
          id="join-email"
          type="email"
          value={email}
          readOnly
          autoComplete="username"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="join-password" className={labelClass}>
          Choose a password
        </label>
        <input
          id="join-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          placeholder="Minimum 8 characters"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="join-confirm" className={labelClass}>
          Type it again
        </label>
        <input
          id="join-confirm"
          name="confirm"
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          className={inputClass}
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer"
      >
        {pending ? "Creating account..." : "Create Account"}
        <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}
