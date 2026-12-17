"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { ActionSheet } from "./ui/ActionSheet";
import { DesignerAvatar } from "./ui/Badges";
import { ConfirmDialog } from "./ui/ConfirmDialog";
import { ErpLinksSection } from "./ErpLinksSection";
import { PageCodeSection } from "./PageCodeSection";
import {
  COLOR_TOKENS,
  type ColorToken,
  type Designer,
} from "@/lib/types";

interface TeamManagerProps {
  initialDesigners: Designer[];
  /** Whether this team has set a code for its locked pages. */
  hasPageCode: boolean;
}

export function TeamManager({
  initialDesigners,
  hasPageCode,
}: TeamManagerProps) {
  const router = useRouter();
  const [designers, setDesigners] = useState<Designer[]>(initialDesigners);
  const [prevInitialDesigners, setPrevInitialDesigners] =
    useState<Designer[]>(initialDesigners);
  if (initialDesigners !== prevInitialDesigners) {
    setPrevInitialDesigners(initialDesigners);
    setDesigners(initialDesigners);
  }

  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [email, setEmail] = useState("");
  const [colorToken, setColorToken] = useState<ColorToken>("indigo");
  const [creating, setCreating] = useState(false);
  /** Phones only: wider screens always show the form. */
  const [addOpen, setAddOpen] = useState(initialDesigners.length === 0);
  const [deleting, setDeleting] = useState<Designer | null>(null);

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
          role: role.trim() || "Team Member",
          email: email.trim() || null,
          colorToken,
        }),
      });
      const data = (await response.json()) as {
        designer?: Designer;
        error?: string;
      };

      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to add team member.");
      }

      setDesigners((prev) => [...prev, data.designer!]);
      setName("");
      setEmail("");
      setAddOpen(false);
      router.refresh();
      setFeedback({
        tone: "success",
        text: `${data.designer.name} added to your team.`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err instanceof Error ? err.message : "Unable to add team member.",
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
          role: editRole.trim() || "Team Member",
          email: editEmail.trim() || null,
          colorToken: editColor,
        }),
      });
      const data = (await response.json()) as {
        designer?: Designer;
        error?: string;
      };

      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to update team member.");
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
        text: err instanceof Error ? err.message : "Unable to update team member.",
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
          ? `${data.designer.name} is active again.`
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
        throw new Error(data.error || "Failed to delete team member.");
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
        text: err instanceof Error ? err.message : "Failed to delete team member.",
      });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            My Team
          </h1>
          <button
            type="button"
            aria-expanded={addOpen}
            onClick={() => setAddOpen((open) => !open)}
            className="sm:hidden inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white cursor-pointer"
          >
            {addOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {addOpen ? "Close" : "Add member"}
          </button>
        </div>
        <p className="max-sm:hidden text-sm text-slate-500 mt-0.5">
          Manage the people you assign tasks to and the code for your locked
          pages.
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
      <section
        className={`bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-6 ${
          addOpen ? "" : "max-sm:hidden"
        }`}
      >
        <h2 className="text-base font-semibold text-slate-900 mb-4">
          Add New Team Member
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
              placeholder="e.g. Video Editor, Copywriter"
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
              The team member can sign up with this email to see their own tasks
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
            <span>{creating ? "Adding..." : "Add Team Member"}</span>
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
            No team members added yet. Add your first team member above.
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
                  className={`p-4 max-sm:pr-2 sm:px-6 flex items-center justify-between gap-3 ${
                    d.is_active ? "bg-white" : "bg-slate-50/70 opacity-75"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <DesignerAvatar name={d.name} color={d.color_token} />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="text-sm font-medium text-slate-900 break-words">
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
                      <p className="text-xs text-slate-500 mt-0.5 break-words">
                        {d.role}
                        {d.email ? ` • ${d.email}` : ""}
                      </p>
                    </div>
                  </div>

                  <ActionSheet
                    title={d.name}
                    className="sm:hidden shrink-0"
                    actions={[
                      { label: "Edit", onClick: () => startEditing(d) },
                      {
                        label: d.is_active ? "Archive" : "Restore",
                        onClick: () => handleToggleActive(d),
                      },
                      { label: "Delete", danger: true, onClick: () => setDeleting(d) },
                    ]}
                  />

                  <div className="hidden sm:flex shrink-0 items-center gap-2">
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
                      onClick={() => setDeleting(d)}
                      title="Delete team member (only when no tasks are assigned)"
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

      <PageCodeSection hasCode={hasPageCode} />

      {deleting ? (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          confirmLabel="Yes, delete"
          busy={false}
          onConfirm={() => {
            setDeleting(null);
            void handleDeleteDesigner(deleting);
          }}
          onCancel={() => setDeleting(null)}
        >
          <p>
            This can&apos;t be undone, and only works when no tasks are assigned to them. To keep
            their work history, use Archive instead.
          </p>
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
