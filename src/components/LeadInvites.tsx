"use client";

import { useState } from "react";
import { Check, Copy, UserPlus } from "lucide-react";
import { formatDate } from "@/lib/format-date";
import type { LeadInvite, Team } from "@/lib/types";

const fieldClass =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
const quietButtonClass =
  "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer";

type Send = <T>(url: string, method: string, body: unknown, success: string) => Promise<T | null>;

/** Adds new leads: the owner sends each one a private link to set their password. */
export function LeadInvites({
  initialInvites,
  teams,
  busy,
  send,
}: {
  initialInvites: LeadInvite[];
  teams: Team[];
  busy: boolean;
  send: Send;
}) {
  const [invites, setInvites] = useState(initialInvites);
  const [prevInvites, setPrevInvites] = useState(initialInvites);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [teamId, setTeamId] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  /** Shown as text when the browser won't allow copying. */
  const [shownId, setShownId] = useState<string | null>(null);

  if (initialInvites !== prevInvites) {
    setPrevInvites(initialInvites);
    setInvites(initialInvites);
  }

  const linkFor = (invite: LeadInvite) => `${window.location.origin}/join?invite=${invite.token}`;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const data = await send<{ invite: LeadInvite }>(
      "/api/teams/invites",
      "POST",
      { fullName: name, email, teamId },
      `Now copy the link and send it to ${name.trim()}.`
    );
    if (data) {
      setInvites((prev) => [...prev.filter((i) => i.email !== data.invite.email), data.invite]);
      setName("");
      setEmail("");
      setTeamId("");
    }
  }

  async function copy(invite: LeadInvite) {
    try {
      await navigator.clipboard.writeText(linkFor(invite));
      setCopiedId(invite.id);
      window.setTimeout(() => setCopiedId((id) => (id === invite.id ? null : id)), 2500);
    } catch {
      setShownId(invite.id);
    }
  }

  async function cancel(invite: LeadInvite) {
    const done = await send(
      `/api/teams/invites?id=${invite.id}`,
      "DELETE",
      null,
      `${invite.full_name}'s link no longer works.`
    );
    if (done) setInvites((prev) => prev.filter((i) => i.id !== invite.id));
  }

  return (
    <div className="border-b border-slate-200 px-5 py-4">
      <form
        onSubmit={add}
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-2"
      >
        <input
          aria-label="Lead's name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={120}
          autoComplete="off"
          placeholder="Full name"
          className={fieldClass}
        />
        <input
          aria-label="Lead's email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          maxLength={254}
          autoComplete="off"
          placeholder="Email"
          className={fieldClass}
        />
        <select
          aria-label="Team for the new lead"
          value={teamId}
          onChange={(e) => setTeamId(e.target.value)}
          required
          className={fieldClass}
        >
          <option value="">Choose team…</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
        >
          <UserPlus className="h-4 w-4" />
          Add Team Lead
        </button>
      </form>

      {invites.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {invites.map((invite) => (
            <li key={invite.id} className="rounded-xl border border-sky-200 bg-sky-50/60 px-4 py-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 break-words">
                    {invite.full_name}
                    <span className="ml-2 rounded-full border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-700">
                      Invited
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 break-all">
                    {invite.email} • {teams.find((t) => t.id === invite.team_id)?.name} • Link
                    works once, until {formatDate(invite.expires_at.slice(0, 10))}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" onClick={() => copy(invite)} className={quietButtonClass}>
                    {copiedId === invite.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedId === invite.id ? "Copied" : "Copy link"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => cancel(invite)}
                    className={quietButtonClass}
                  >
                    Cancel invite
                  </button>
                </div>
              </div>
              {shownId === invite.id ? (
                <input
                  readOnly
                  autoFocus
                  aria-label="Invitation link"
                  value={linkFor(invite)}
                  onFocus={(e) => e.target.select()}
                  className={`${fieldClass} mt-2`}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
