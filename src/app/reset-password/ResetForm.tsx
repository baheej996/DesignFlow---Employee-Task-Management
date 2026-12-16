"use client";

import { useActionState } from "react";
import Link from "next/link";
import { resetPasswordAction, type ResetState } from "./actions";

const initialState: ResetState = {};
const inputClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
const labelClass = "block text-xs font-medium text-slate-700 mb-1.5";

export function ResetForm({ tokenHash }: { tokenHash: string }) {
  const [state, formAction, pending] = useActionState(resetPasswordAction, initialState);

  if (!tokenHash || state.linkFailed) {
    return (
      <div role="alert">
        <h1 className="text-base font-semibold text-slate-900">This link doesn&apos;t work</h1>
        <p className="mt-2 text-sm text-slate-600">
          It has expired or was already used. Only the newest link works, so if you asked more than
          once, open the latest email.
        </p>
        <Link
          href="/forgot-password"
          className="mt-5 inline-block text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          Send a new link
        </Link>
      </div>
    );
  }

  return (
    <>
      <h1 className="mb-5 text-base font-semibold text-slate-900">Choose a new password</h1>
      <form action={formAction} className="space-y-4">
        {state.error ? (
          <p
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
          >
            {state.error}
          </p>
        ) : null}
        <input type="hidden" name="token_hash" value={tokenHash} />
        <div>
          <label htmlFor="reset-password" className={labelClass}>
            New password
          </label>
          <input
            id="reset-password"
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
          <label htmlFor="reset-confirm" className={labelClass}>
            Type it again
          </label>
          <input
            id="reset-confirm"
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
          className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer"
        >
          {pending ? "Saving..." : "Save and Sign In"}
        </button>
      </form>
    </>
  );
}
