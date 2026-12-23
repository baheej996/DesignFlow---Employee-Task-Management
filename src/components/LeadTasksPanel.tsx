"use client";

import { useState, useSyncExternalStore } from "react";
import { Crown, Plus } from "lucide-react";
import { useNow } from "./ui/DueDateBadge";
import {
  getLeadTaskTitle,
  getLocalDateString,
  type Designer,
  type TaskItem,
} from "@/lib/types";

const SKIP_KEY = "designflow.leadTaskSkippedDate";
const SKIP_EVENT = "designflow:lead-task-skip";

function subscribeSkip(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SKIP_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SKIP_EVENT, onChange);
  };
}

function readSkip(): string | null {
  try {
    return localStorage.getItem(SKIP_KEY);
  } catch {
    return null;
  }
}

function writeSkip(date: string) {
  try {
    localStorage.setItem(SKIP_KEY, date);
  } catch {
    // Private mode: the box just stays visible.
  }
  window.dispatchEvent(new Event(SKIP_EVENT));
}

/** The lead's own team member profile: the one with their sign-in email. */
export function findDesignerByEmail(
  designers: Designer[],
  email: string | null | undefined
): Designer | null {
  const target = email?.trim().toLowerCase();
  if (!target) return null;
  return (
    designers.find((d) => d.is_active && d.email?.trim().toLowerCase() === target) ??
    null
  );
}

interface LeadTasksPanelProps {
  teamName: string;
  /** Sign-in email of the lead viewing the page. */
  leadEmail: string;
  designers: Designer[];
  tasks: TaskItem[];
  onTasksCreated: (result: { tasks: TaskItem[] }) => void;
  onError: (message: string) => void;
}

/**
 * Suggests the signed-in lead's own daily "LEADING <TEAM> TEAM" task, Monday
 * to Saturday, until it has been added for today. Each lead sees only their own.
 */
export function LeadTasksPanel({
  teamName,
  leadEmail,
  designers,
  tasks,
  onTasksCreated,
  onError,
}: LeadTasksPanelProps) {
  const nowMs = useNow();
  const skippedDate = useSyncExternalStore(subscribeSkip, readSkip, () => null);
  const [adding, setAdding] = useState(false);

  // Nothing until the browser's clock is known (avoids a server/client mismatch).
  if (nowMs === null) return null;
  const now = new Date(nowMs);
  if (now.getDay() === 0) return null; // No lead task on Sunday.
  const today = getLocalDateString(now);
  if (skippedDate === today) return null;

  const title = getLeadTaskTitle(teamName);
  const lead = findDesignerByEmail(designers, leadEmail);
  const alreadyAdded =
    lead !== null &&
    tasks.some(
      (t) =>
        t.designer_id === lead.id &&
        t.assigned_date === today &&
        (t.title ?? "").trim().toUpperCase() === title
    );
  if (alreadyAdded) return null;

  async function handleConfirm() {
    if (!lead) return;
    setAdding(true);
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tasks: [
            {
              assignedDate: today,
              designerId: lead.id,
              title,
              description: "",
              priority: "Standard",
              itemCount: 1,
              workSource: "inhouse",
              syncToErp: true,
              isCompleted: false,
              idempotencyKey: crypto.randomUUID(),
            },
          ],
        }),
      });
      const data = (await response.json()) as { tasks?: TaskItem[]; error?: string };
      if (!response.ok || !data.tasks) {
        throw new Error(data.error || "Failed to add the lead task.");
      }
      onTasksCreated({ tasks: data.tasks });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Failed to add the lead task.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <section
      aria-labelledby="lead-task-title"
      className="flex flex-wrap items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50/50 px-4 py-3 shadow-xs"
    >
      <Crown className="h-5 w-5 text-violet-600 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-violet-700">
          Today&apos;s lead task
        </p>
        <h2 id="lead-task-title" className="text-sm font-semibold text-slate-900 truncate">
          {title}
        </h2>
        <p className="text-xs text-slate-500">
          {lead
            ? `${lead.name} · Standard · Add to ERP`
            : `To confirm it, add yourself on the Team page with the email ${leadEmail}.`}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          disabled={adding}
          onClick={() => writeSkip(today)}
          title="Hide today's suggestion (it comes back tomorrow)"
          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-white hover:text-slate-700 disabled:opacity-40 cursor-pointer"
        >
          Skip today
        </button>
        {lead ? (
          <button
            type="button"
            disabled={adding}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {adding ? "Adding…" : "Confirm"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
