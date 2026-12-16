"use client";

import { useState } from "react";
import { useManagerInbox } from "./ManagerInbox";

const fieldClass =
  "w-full sm:w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
const quietButtonClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer";

/** Where a lead saves, changes or removes their own ERP login. */
export function ErpLoginForm({
  username,
  saved,
  onChanged,
}: {
  /** Username in use now, or null when there is none. */
  username: string | null;
  /** False when the owner is using the login from the site's settings. */
  saved: boolean;
  onChanged: () => void;
}) {
  const { refresh } = useManagerInbox();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/erp/login", {
        method,
        headers: { "Content-Type": "application/json" },
        body: method === "POST" ? JSON.stringify({ username: name, password }) : undefined,
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Please try again.");
      setName("");
      setPassword("");
      setOpen(false);
      setConfirmRemove(false);
      onChanged();
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const showForm = open || !username;

  return (
    <div className="border-b border-slate-100 px-5 py-4">
      {username ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <span className="mr-auto min-w-0 break-words">
            Your ERP login: <strong className="font-medium text-slate-900">{username}</strong>
            {!saved ? <span className="text-slate-500"> (from the site settings)</span> : null}
          </span>
          {confirmRemove ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => send("DELETE")}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                Remove login
              </button>
              <button type="button" onClick={() => setConfirmRemove(false)} className={quietButtonClass}>
                Keep
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={() => setOpen((v) => !v)} className={quietButtonClass}>
                {open ? "Cancel" : "Change"}
              </button>
              {saved ? (
                <button type="button" onClick={() => setConfirmRemove(true)} className={quietButtonClass}>
                  Remove
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : (
        <p className="text-sm text-slate-700">
          Enter the login you use on erp.vandmark.com. Requests and tasks will go through your
          own ERP account.
        </p>
      )}

      {showForm ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send("POST");
          }}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
            autoComplete="off"
            aria-label="ERP employee ID or username"
            placeholder="Employee ID or username"
            className={fieldClass}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            maxLength={200}
            autoComplete="new-password"
            aria-label="ERP password"
            placeholder="ERP password"
            className={fieldClass}
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            {busy ? "Checking..." : "Check and Save"}
          </button>
          <p className="basis-full text-xs text-slate-500">
            Checked with the ERP, then stored encrypted. The password is never shown on this site.
          </p>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-600">
          {error}
        </p>
      ) : null}
    </div>
  );
}
