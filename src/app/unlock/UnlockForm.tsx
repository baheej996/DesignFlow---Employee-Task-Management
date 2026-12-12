"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, KeyRound, Layers } from "lucide-react";
import { unlockAction, type UnlockState } from "./actions";

const initialState: UnlockState = {};

export function UnlockForm() {
  const next = useSearchParams().get("next") ?? "/team";
  const [state, formAction, pending] = useActionState(unlockAction, initialState);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">DesignFlow</h1>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
          <div className="flex items-center gap-2 mb-1">
            <KeyRound className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-semibold text-slate-900">Enter secret code</h2>
          </div>
          <p className="text-sm text-slate-500 mb-5">This page is locked.</p>

          {state.error ? (
            <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{state.error}</span>
            </div>
          ) : null}

          <form action={formAction} className="space-y-4">
            <input type="hidden" name="next" value={next} />
            <input
              name="code"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              autoFocus
              required
              maxLength={12}
              placeholder="••••••"
              aria-label="Secret code"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-center text-lg tracking-[0.4em] text-slate-900 placeholder:text-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={pending}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-60 transition-colors cursor-pointer"
            >
              {pending ? "Checking..." : "Unlock"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Task Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
