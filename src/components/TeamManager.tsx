"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { DesignerAvatar } from "./ui/Badges";
import { ErpLinksSection } from "./ErpLinksSection";
import {
  COLOR_TOKENS,
  type ColorToken,
  type Designer,
  type ManagerProfile,
} from "@/lib/types";

interface TeamManagerProps {
  initialDesigners: Designer[];
  initialManagers: ManagerProfile[];
  currentManagerId: string;
}

export function TeamManager({
  initialDesigners,
  initialManagers,
  currentManagerId,
}: TeamManagerProps) {
  const router = useRouter();
  const [designers, setDesigners] = useState<Designer[]>(initialDesigners);
  const [prevInitialDesigners, setPrevInitialDesigners] =
    useState<Designer[]>(initialDesigners);
  const [managers, setManagers] = useState<ManagerProfile[]>(initialManagers);
  const [prevInitialManagers, setPrevInitialManagers] =
    useState<ManagerProfile[]>(initialManagers);

  if (initialDesigners !== prevInitialDesigners) {
    setPrevInitialDesigners(initialDesigners);
    setDesigners(initialDesigners);
  }

  if (initialManagers !== prevInitialManagers) {
    setPrevInitialManagers(initialManagers);
    setManagers(initialManagers);
  }

  const [name, setName] = useState("");
  const [role, setRole] = useState("UI/UX Designer");
  const [email, setEmail] = useState("");
  const [colorToken, setColorToken] = useState<ColorToken>("indigo");
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editColor, setEditColor] = useState<ColorToken>("indigo");
  const [savingEdit, setSavingEdit] = useState(false);

  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  async function handleAddDesigner(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;

    setCreating(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/designers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          role: role.trim() || "Designer",
          email: email.trim() || null,
          colorToken,
        }),
      });
      const data = (await response.json()) as {
        designer?: Designer;
        error?: string;
      };

      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to add designer.");
      }

      setDesigners((prev) => [...prev, data.designer!]);
      setName("");
      setEmail("");
      router.refresh();
      setFeedback({
        tone: "success",
        text: `${data.designer.name} added to the design team dropdown.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to add designer.",
      });
    } finally {
      setCreating(false);
    }
  }

  function startEditing(d: Designer) {
    setEditingId(d.id);
    setEditName(d.name);
    setEditRole(d.role);
    setEditEmail(d.email ?? "");
    setEditColor(d.color_token);
  }

  async function handleSaveEdit(id: string) {
    if (!editName.trim()) return;
    setSavingEdit(true);
    setFeedback(null);

    try {
      const response = await fetch(`/api/designers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          role: editRole.trim() || "Designer",
          email: editEmail.trim() || null,
          colorToken: editColor,
        }),
      });
      const data = (await response.json()) as {
        designer?: Designer;
        error?: string;
      };

      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to update designer.");
      }

      setDesigners((prev) =>
        prev.map((d) => (d.id === id ? data.designer! : d))
      );
      setEditingId(null);
      router.refresh();
      setFeedback({
        tone: "success",
        text: `Updated ${data.designer.name}'s profile.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to update designer.",
      });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleActive(d: Designer) {
    setFeedback(null);
    try {
      const response = await fetch(`/api/designers/${d.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !d.is_active }),
      });
      const data = (await response.json()) as {
        designer?: Designer;
        error?: string;
      };
      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to update status.");
      }

      setDesigners((prev) =>
        prev.map((item) => (item.id === d.id ? data.designer! : item))
      );
      router.refresh();
      setFeedback({
        tone: "success",
        text: data.designer.is_active
          ? `${data.designer.name} restored to active designer list.`
          : `${data.designer.name} archived (past tasks remain intact).`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to update status.",
      });
    }
  }

  async function handleDeleteDesigner(d: Designer) {
    setFeedback(null);
    try {
      const response = await fetch(`/api/designers/${d.id}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || "Failed to delete designer.");
      }

      setDesigners((prev) => prev.filter((item) => item.id !== d.id));
      router.refresh();
      setFeedback({
        tone: "success",
        text: `${d.name} removed from the team.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Failed to delete designer.",
      });
    }
  }

  async function handleToggleManager(m: ManagerProfile) {
    setFeedback(null);
    try {
      const response = await fetch("/api/managers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: m.user_id,
          isActive: !m.is_active,
        }),
      });
      const data = (await response.json()) as {
        manager?: ManagerProfile;
        error?: string;
      };
      if (!response.ok || !data.manager) {
        throw new Error(data.error || "Failed to update manager access.");
      }

      setManagers((prev) =>
        prev.map((item) => (item.user_id === m.user_id ? data.manager! : item))
      );
      setFeedback({
        tone: "success",
        text: `${data.manager.email} is now ${
          data.manager.is_active ? "active" : "inactive"
        }.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to update manager access.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Design Team &amp; Access
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Manage the designers selectable in your task assignment dropdown and
          review manager access.
        </p>
      </div>

      {feedback ? (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.tone === "success" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Add Designer Form */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Add New Designer
        </h2>
        <form
          onSubmit={handleAddDesigner}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
        >
          <div>
            <label
              htmlFor="designer-name"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Full Name
            </label>
            <input
              id="designer-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Elena Vance"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="designer-role"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Role / Specialty
            </label>
            <input
              id="designer-role"
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Senior Product Designer"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="designer-email"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Email (Optional)
            </label>
            <input
              id="designer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="elena@company.com"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              The designer can sign up with this email to see their own tasks
              (read-only).
            </p>
          </div>

          <div>
            <label
              htmlFor="designer-color"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Badge Color
            </label>
            <select
              id="designer-color"
              value={colorToken}
              onChange={(e) => setColorToken(e.target.value as ColorToken)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 capitalize focus:border-indigo-500 focus:outline-none"
            >
              {COLOR_TOKENS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors h-[38px] cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? "Adding..." : "Add Designer"}</span>
          </button>
        </form>
      </section>

      {/* Designers List */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Team Members ({designers.length})
          </h2>
          <span className="text-xs text-slate-500">
            {designers.filter((d) => d.is_active).length} active
          </span>
        </div>

        {designers.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No designers added yet. Add your first team member above.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {designers.map((d) => {
              const isEditing = editingId === d.id;

              if (isEditing) {
                return (
                  <div
                    key={d.id}
                    className="p-4 sm:px-6 bg-indigo-50/30 grid grid-cols-1 sm:grid-cols-5 gap-3 items-center"
                  >
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      placeholder="Name"
                    />
                    <input
                      type="text"
                      value={editRole}
                      onChange={(e) => setEditRole(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      placeholder="Role"
                    />
                    <input
                      type="email"
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                      placeholder="Email"
                    />
                    <select
                      value={editColor}
                      onChange={(e) =>
                        setEditColor(e.target.value as ColorToken)
                      }
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm capitalize"
                    >
                      {COLOR_TOKENS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-2 justify-end">
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(d.id)}
                        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={d.id}
                  className={`p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    d.is_active ? "bg-white" : "bg-slate-50/70 opacity-75"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <DesignerAvatar name={d.name} color={d.color_token} />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-slate-900">
                          {d.name}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            d.is_active
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-slate-100 text-slate-600 border border-slate-200"
                          }`}
                        >
                          {d.is_active ? "Active" : "Archived"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {d.role}
                        {d.email ? ` • ${d.email}` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => startEditing(d)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleActive(d)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {d.is_active ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-amber-600" />
                          Archive
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                          Restore
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteDesigner(d)}
                      title="Delete designer (only when no tasks are assigned)"
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <ErpLinksSection
        designers={designers}
        onDesignerUpdated={(updated) =>
          setDesigners((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
        }
      />

      {/* Manager Accounts */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <ShieldCheck className="h-4.5 w-4.5 text-indigo-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Manager Access Control
            </h2>
            <p className="text-xs text-slate-500">
              Only active managers can view and manage tasks, designers, and
              team settings.
            </p>
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {managers.map((m) => {
            const isSelf = m.user_id === currentManagerId;
            return (
              <div
                key={m.user_id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      {m.full_name || m.email}
                    </span>
                    {isSelf ? (
                      <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
                        You
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{m.email}</p>
                </div>

                <div className="flex items-center gap-3">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      m.is_active
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-700 border border-amber-200"
                    }`}
                  >
                    {m.is_active ? "Active Manager" : "Pending Approval"}
                  </span>

                  {!isSelf ? (
                    <button
                      type="button"
                      onClick={() => handleToggleManager(m)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {m.is_active ? "Revoke Access" : "Approve Manager"}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
