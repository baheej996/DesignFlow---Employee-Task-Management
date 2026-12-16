"use client";

import { useActionState } from "react";
import Link from "next/link";
import { AuthCard } from "@/components/AuthCard";
import { forgotPasswordAction, type ForgotState } from "./actions";

const initialState: ForgotState = {};

export default function ForgotPasswordPage() {
  const [state, formAction, pending] = useActionState(forgotPasswordAction, initialState);

  return (
    <AuthCard>
      {state.sent ? (
        <div role="status">
          <h1 className="text-base font-semibold text-slate-900">Check your email</h1>
          <p className="mt-2 text-sm text-slate-600">
            If that email has an account, we&apos;ve sent it a link to choose a new password. It can
            take a few minutes. If it isn&apos;t in your inbox, look in the spam folder.
          </p>
        </div>
      ) : (
        <>
          <h1 className="text-base font-semibold text-slate-900">Forgot your password?</h1>
          <p className="mt-1 mb-5 text-sm text-slate-600">
            Enter the email you sign in with. We&apos;ll send you a link to choose a new password.
          </p>
          <form action={formAction} className="space-y-4">
            {state.error ? (
              <p
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700"
              >
                {state.error}
              </p>
            ) : null}
            <input
              name="email"
              type="email"
              required
              autoComplete="email"
              aria-label="Email"
              placeholder="you@company.com"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {pending ? "Sending..." : "Send Reset Link"}
            </button>
          </form>
        </>
      )}
      <Link
        href="/login"
        className="mt-5 inline-block text-sm font-medium text-indigo-700 hover:text-indigo-900"
      >
        Back to sign in
      </Link>
    </AuthCard>
  );
}
