"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { LeadInvites } from "./LeadInvites";
import { ActionSheet } from "./ui/ActionSheet";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { ToastPopup, useToast } from "./ui/Toast";
import { formatDate } from "@/lib/format-date";
import type { LeadInvite, ManagerProfile, Team } from "@/lib/types";

const fieldClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";
const buttonClass =
  "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer";

/** Owner's page: create teams and decide which lead runs which team. */
export function TeamsAdmin({
  initialTeams,
  initialManagers,
  initialInvites,
  loadError,
}: {
  initialTeams: Team[];
  initialManagers: ManagerProfile[];
  initialInvites: LeadInvite[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [teams, setTeams] = useState(initialTeams);
  const [managers, setManagers] = useState(initialManagers);
  const [prevTeams, setPrevTeams] = useState(initialTeams);
  const [prevManagers, setPrevManagers] = useState(initialManagers);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  /** Team picked for each account before approving or moving them. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [confirmResetId, setConfirmResetId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<ManagerProfile | null>(null);
  const [deletingTeam, setDeletingTeam] = useState<Team | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast, showToast, dismissToast } = useToast();

  if (initialTeams !== prevTeams) {
    setPrevTeams(initialTeams);
    setTeams(initialTeams);
  }
  if (initialManagers !== prevManagers) {
    setPrevManagers(initialManagers);
    setManagers(initialManagers);
  }

  /** Sends a request, then shows how it went. Returns the response, or null on failure. */
  async function send<T>(
    url: string,
    method: string,
    body: unknown,
    success: string
  ): Promise<T | null> {
    setBusy(true);
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === null ? undefined : JSON.stringify(body),
      });
      const data = (await response.json()) as T & { error?: string };
      if (!response.ok) throw new Error(data.error || "Please try again.");
      showToast({ tone: "success", title: "Saved", detail: success });
      router.refresh();
      return data;
    } catch (err) {
      showToast({
        tone: "error",
        title: "Not Saved",
        detail: err instanceof Error ? err.message : "Please try again.",
      });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function addTeam(e: React.FormEvent) {
    e.preventDefault();
    const name = newName.trim();
    if (!name) return;
    const data = await send<{ team: Team }>("/api/teams", "POST", { name }, `${name} was created.`);
    if (data) {
      setTeams((prev) => [...prev, data.team]);
      setNewName("");
    }
  }

  async function renameTeam() {
    if (!editing?.name.trim()) return;
    const data = await send<{ team: Team }>("/api/teams", "POST", editing, "Team renamed.");
    if (data) {
      setTeams((prev) => prev.map((t) => (t.id === data.team.id ? data.team : t)));
      setEditing(null);
    }
  }

  async function setAccess(m: ManagerProfile, isActive: boolean, teamId: string | null) {
    const who = m.full_name || m.email;
    const teamName = teams.find((t) => t.id === teamId)?.name;
    const data = await send<{ manager: ManagerProfile }>(
      "/api/managers",
      "PATCH",
      { userId: m.user_id, isActive, teamId },
      isActive ? `${who} now leads ${teamName}.` : `${who} no longer has access.`
    );
    if (data) {
      setManagers((prev) => prev.map((x) => (x.user_id === m.user_id ? data.manager : x)));
    }
  }

  async function renameLead() {
    if (!renaming?.name.trim()) return;
    const data = await send<{ manager: ManagerProfile }>(
      "/api/managers",
      "PATCH",
      { userId: renaming.id, fullName: renaming.name },
      "Name changed."
    );
    if (data) {
      setManagers((prev) => prev.map((m) => (m.user_id === renaming.id ? data.manager : m)));
      setRenaming(null);
    }
  }

  async function deleteLead(m: ManagerProfile) {
    const data = await send(
      `/api/managers?userId=${m.user_id}`,
      "DELETE",
      null,
      `${m.full_name || m.email} was deleted.`
    );
    if (data) setManagers((prev) => prev.filter((x) => x.user_id !== m.user_id));
    setDeleting(null);
  }

  async function deleteTeam(team: Team) {
    const data = await send(
      `/api/teams?id=${team.id}`,
      "DELETE",
      null,
      `${team.name} was deleted.`
    );
    if (data) setTeams((prev) => prev.filter((t) => t.id !== team.id));
    setDeletingTeam(null);
  }

  async function resetCode(team: Team) {
    await send(
      `/api/teams/${team.id}/page-lock`,
      "DELETE",
      null,
      `${team.name}'s page code was removed. Its lead can set a new one.`
    );
    setConfirmResetId(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">All Teams</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Create teams and choose who leads them. Each lead sees only their own team&apos;s
          work, and you see only yours.
        </p>
        {loadError ? (
          <p
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
          >
            Failed to load from Supabase: {loadError}
          </p>
        ) : null}
      </div>
      <ToastPopup toast={toast} onDismiss={dismissToast} />

      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Teams ({teams.length})</h2>
          <form onSubmit={addTeam} className="flex items-center gap-2">
            <input
              aria-label="New team name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={80}
              placeholder="e.g. Video Editing"
              className={`${fieldClass} min-w-0 flex-1`}
            />
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Team
            </button>
          </form>
        </div>
        <ul className="divide-y divide-slate-100">
          {teams.map((team) => {
            const leads = managers.filter((m) => m.is_active && m.team_id === team.id);
            const isEditing = editing?.id === team.id;
            return (
              <li
                key={team.id}
                className={`flex sm:flex-row sm:items-center justify-between gap-3 px-5 py-4 ${
                  isEditing || confirmResetId === team.id
                    ? "flex-col"
                    : "items-center max-sm:pr-2"
                }`}
              >
                {isEditing ? (
                  <input
                    aria-label="Team name"
                    autoFocus
                    value={editing.name}
                    maxLength={80}
                    onChange={(e) => setEditing({ id: team.id, name: e.target.value })}
                    className={`${fieldClass} min-w-0 flex-1`}
                  />
                ) : (
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 break-words">{team.name}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {leads.length > 0
                        ? `Led by ${leads.map((m) => m.full_name || m.email).join(", ")}`
                        : "No lead yet"}
                    </p>
                  </div>
                )}
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {isEditing ? (
                    <>
                      <button type="button" disabled={busy} onClick={renameTeam} className={buttonClass}>
                        Save
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className={buttonClass}>
                        Cancel
                      </button>
                    </>
                  ) : confirmResetId === team.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => resetCode(team)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
                      >
                        Remove code
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetId(null)}
                        className={buttonClass}
                      >
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <ActionSheet
                        title={team.name}
                        className="sm:hidden"
                        actions={[
                          {
                            label: "Rename",
                            onClick: () => setEditing({ id: team.id, name: team.name }),
                          },
                          { label: "Reset page code", onClick: () => setConfirmResetId(team.id) },
                          // Only a team without a lead can be empty.
                          ...(leads.length === 0
                            ? [
                                {
                                  label: "Delete team",
                                  danger: true,
                                  disabled: busy,
                                  onClick: () => setDeletingTeam(team),
                                },
                              ]
                            : []),
                        ]}
                      />
                      <button
                        type="button"
                        onClick={() => setEditing({ id: team.id, name: team.name })}
                        className={`${buttonClass} max-sm:hidden`}
                      >
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmResetId(team.id)}
                        title="For a lead who forgot their page code"
                        className={`${buttonClass} max-sm:hidden`}
                      >
                        Reset page code
                      </button>
                      {leads.length === 0 ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeletingTeam(team)}
                          title="Only empty teams can be deleted"
                          className="max-sm:hidden inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-slate-900">Team Leads</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Add a lead, then send them their private link. They choose their own password and go
            straight to their team.
          </p>
        </div>
        <LeadInvites initialInvites={initialInvites} teams={teams} busy={busy} send={send} />
        <ul className="divide-y divide-slate-100">
          {managers.map((m) => {
            const teamId = picked[m.user_id] ?? m.team_id ?? "";
            return (
              <li
                key={m.user_id}
                className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-5 py-4"
              >
                {!m.is_owner && renaming?.id !== m.user_id ? (
                  <ActionSheet
                    title={m.full_name || m.email}
                    className="sm:hidden absolute right-2 top-2.5"
                    actions={[
                      {
                        label: "Edit name",
                        onClick: () => setRenaming({ id: m.user_id, name: m.full_name ?? "" }),
                      },
                      ...(m.is_active
                        ? [
                            {
                              label: "Remove access",
                              disabled: busy,
                              onClick: () => void setAccess(m, false, null),
                            },
                          ]
                        : []),
                      {
                        label: "Delete",
                        danger: true,
                        disabled: busy,
                        onClick: () => setDeleting(m),
                      },
                    ]}
                  />
                ) : null}
                <div className={`min-w-0 ${m.is_owner ? "" : "max-sm:pr-9"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    {renaming?.id === m.user_id ? (
                      <>
                        <input
                          aria-label={`New name for ${m.full_name || m.email}`}
                          autoFocus
                          value={renaming.name}
                          maxLength={120}
                          onChange={(e) => setRenaming({ id: m.user_id, name: e.target.value })}
                          className={fieldClass}
                        />
                        <button type="button" disabled={busy} onClick={renameLead} className={buttonClass}>
                          Save
                        </button>
                        <button type="button" onClick={() => setRenaming(null)} className={buttonClass}>
                          Cancel
                        </button>
                      </>
                    ) : (
                      <span className="text-sm font-medium text-slate-900 break-words">
                        {m.full_name || m.email}
                      </span>
                    )}
                    {!m.is_owner && renaming?.id !== m.user_id ? (
                      <button
                        type="button"
                        onClick={() => setRenaming({ id: m.user_id, name: m.full_name ?? "" })}
                        aria-label={`Edit name of ${m.full_name || m.email}`}
                        title="Edit name"
                        className="max-sm:hidden rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                        m.is_owner
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                          : m.is_active
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-amber-200 bg-amber-50 text-amber-700"
                      }`}
                    >
                      {m.is_owner ? "You (owner)" : m.is_active ? "Active" : "No access"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 break-all">
                    {m.email} • Joined {formatDate(m.created_at.slice(0, 10))}
                  </p>
                </div>
                {m.is_owner ? (
                  <span className="text-xs text-slate-500">
                    {teams.find((t) => t.id === m.team_id)?.name}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Team for ${m.full_name || m.email}`}
                      value={teamId}
                      onChange={(e) =>
                        setPicked((prev) => ({ ...prev, [m.user_id]: e.target.value }))
                      }
                      className={`${fieldClass} max-sm:min-w-0 max-sm:flex-1`}
                    >
                      <option value="">Choose team…</option>
                      {teams.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    {!m.is_active || teamId !== m.team_id ? (
                      <button
                        type="button"
                        disabled={busy || !teamId}
                        onClick={() => setAccess(m, true, teamId)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                      >
                        {m.is_active ? "Move" : "Approve"}
                      </button>
                    ) : null}
                    {m.is_active ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setAccess(m, false, null)}
                        className={`${buttonClass} max-sm:hidden`}
                      >
                        Remove access
                      </button>
                    ) : null}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDeleting(m)}
                      className="max-sm:hidden inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {deletingTeam ? (
        <ConfirmDialog
          title={`Delete ${deletingTeam.name}?`}
          confirmLabel="Yes, delete"
          busy={busy}
          onConfirm={() => deleteTeam(deletingTeam)}
          onCancel={() => setDeletingTeam(null)}
        >
          <p>
            Only an empty team can be deleted: no lead, no pending invitation, no team members
            (archived ones too) and no tasks. If anything is still in it, nothing is deleted and
            you&apos;ll be told why.
          </p>
          <p>This can&apos;t be undone.</p>
        </ConfirmDialog>
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`Delete ${deleting.full_name || deleting.email}?`}
          confirmLabel="Yes, delete"
          busy={busy}
          onConfirm={() => deleteLead(deleting)}
          onCancel={() => setDeleting(null)}
        >
          <p className="break-words">
            This deletes the account of {deleting.email} and their saved ERP login. They won&apos;t
            be able to sign in, and this can&apos;t be undone.
          </p>
          <p>
            Their team keeps all its members, tasks and reviews. To block someone for a while, use
            &quot;Remove access&quot; instead.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
