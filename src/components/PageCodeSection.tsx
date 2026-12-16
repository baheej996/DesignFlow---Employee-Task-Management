"use client";

import { useActionState } from "react";
import { KeyRound } from "lucide-react";
import { setPageCodeAction, type SetCodeState } from "@/app/unlock/actions";

const initialState: SetCodeState = {};

/** Lets a lead set or change the secret code for their own team's locked pages. */
export function PageCodeSection({ hasCode }: { hasCode: boolean }) {
  const [state, formAction, pending] = useActionState(setPageCodeAction, initialState);
  const isSet = hasCode || state.saved;

  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <KeyRound className="h-4.5 w-4.5 text-indigo-600" />
        <h2 className="text-base font-semibold text-slate-900">Page Code</h2>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {isSet
          ? "Your Reports, Performance and Team pages ask for this code. If you change it, other devices need the new one."
          : "No code is set, so your Reports, Performance and Team pages open without one."}
      </p>
      <form action={formAction} className="mt-4 flex flex-wrap items-center gap-2">
        <input
          name="code"
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          required
          pattern="[0-9]{6,12}"
          maxLength={12}
          title="6 to 12 digits"
          placeholder="6 to 12 digits"
          aria-label="New page code"
          className="w-44 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
        >
          {pending ? "Saving..." : isSet ? "Change Code" : "Set Code"}
        </button>
        {state.error ? (
          <p role="alert" className="text-sm text-rose-600">
            {state.error}
          </p>
        ) : state.saved ? (
          <p role="status" className="text-sm text-emerald-700">
            Code saved.
          </p>
        ) : null}
      </form>
    </section>
  );
}
