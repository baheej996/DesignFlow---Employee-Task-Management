"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Info,
  Save,
} from "lucide-react";
import { formatPoints } from "@/lib/reviews/scoring";
import type { DeductionMode, PerformanceSettings } from "@/lib/types";

interface PerformanceSettingsFormProps {
  initialSettings: PerformanceSettings;
  loadError: string | null;
}

const INPUT_CLASS =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

export function PerformanceSettingsForm({
  initialSettings,
  loadError,
}: PerformanceSettingsFormProps) {
  const [bonus, setBonus] = useState(String(initialSettings.first_submission_bonus));
  const [deduction, setDeduction] = useState(
    String(initialSettings.revision_deduction)
  );
  const [mode, setMode] = useState<DeductionMode>(initialSettings.deduction_mode);
  const [freeRevisions, setFreeRevisions] = useState(
    String(initialSettings.free_revisions)
  );
  const [cap, setCap] = useState(
    initialSettings.max_deduction_per_task === null
      ? ""
      : String(initialSettings.max_deduction_per_task)
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<
    { tone: "success" | "error"; text: string } | null
  >(null);

  // Live example of how deductions accumulate over revisions
  const example = (() => {
    const d = Number(deduction) || 0;
    const free = Math.max(0, Math.trunc(Number(freeRevisions) || 0));
    const max = cap.trim() === "" ? null : Number(cap) || 0;
    let total = 0;
    return [1, 2, 3, 4].map((n) => {
      const chargeable = n - free;
      let amount = chargeable <= 0 ? 0 : mode === "escalating" ? d * chargeable : d;
      if (max !== null) amount = Math.max(0, Math.min(amount, max - total));
      total += amount;
      return { n, amount, total };
    });
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const response = await fetch("/api/performance-settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          first_submission_bonus: bonus,
          revision_deduction: deduction,
          deduction_mode: mode,
          free_revisions: freeRevisions,
          max_deduction_per_task: cap.trim() === "" ? null : cap,
        }),
      });
      const data = (await response.json()) as {
        settings?: PerformanceSettings;
        error?: string;
      };
      if (!response.ok || !data.settings) {
        setMessage({ tone: "error", text: data.error || "Failed to save settings." });
        return;
      }
      setMessage({
        tone: "success",
        text: "Performance settings saved. New rules apply to reviews recorded from now on.",
      });
    } catch {
      setMessage({ tone: "error", text: "Network error while saving settings." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link
          href="/performance"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Monthly Performance Report
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-slate-900 tracking-tight">
          Performance Settings
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure how review outcomes turn into bonus and deduction points.
        </p>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0 mt-0.5" />
          <span className="text-xs">{loadError}</span>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            message.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {message.tone === "success" ? (
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4.5 w-4.5 text-rose-600 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      ) : null}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-6 space-y-6"
      >
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">
            First-Submission Approval Bonus
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ps-bonus" className="block text-xs font-medium text-slate-700 mb-1.5">
                Bonus points
              </label>
              <input
                id="ps-bonus"
                type="number"
                min={0}
                step="0.5"
                required
                value={bonus}
                onChange={(e) => setBonus(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <p className="text-xs text-slate-500 sm:pt-6">
              Awarded once per task when the very first submission is approved
              without any revision. Reopening a task never awards it again.
            </p>
          </div>
        </section>

        <section className="space-y-3 border-t border-slate-100 pt-5">
          <h2 className="text-sm font-semibold text-slate-900">
            Revision Deductions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ps-deduction" className="block text-xs font-medium text-slate-700 mb-1.5">
                Points deducted per revision
              </label>
              <input
                id="ps-deduction"
                type="number"
                min={0}
                step="0.5"
                required
                value={deduction}
                onChange={(e) => setDeduction(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ps-mode" className="block text-xs font-medium text-slate-700 mb-1.5">
                Deduction rule
              </label>
              <select
                id="ps-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as DeductionMode)}
                className={INPUT_CLASS}
              >
                <option value="flat">Flat: same amount for every revision</option>
                <option value="escalating">Escalating: amount × chargeable revision #</option>
              </select>
            </div>
            <div>
              <label htmlFor="ps-free" className="block text-xs font-medium text-slate-700 mb-1.5">
                Free revisions per task
              </label>
              <input
                id="ps-free"
                type="number"
                min={0}
                step={1}
                required
                value={freeRevisions}
                onChange={(e) => setFreeRevisions(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ps-cap" className="block text-xs font-medium text-slate-700 mb-1.5">
                Max deduction per task{" "}
                <span className="font-normal text-slate-400">(blank = no cap)</span>
              </label>
              <input
                id="ps-cap"
                type="number"
                min={0}
                step="0.5"
                value={cap}
                onChange={(e) => setCap(e.target.value)}
                placeholder="No cap"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Example for one task
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {example.map((row) => (
                <div key={row.n} className="rounded-lg bg-white border border-slate-200 px-3 py-2">
                  <p className="text-[11px] text-slate-500">Revision #{row.n}</p>
                  <p className="text-sm font-semibold text-rose-700">
                    −{formatPoints(row.amount)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Total −{formatPoints(row.total)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
          <Info className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Points are calculated and stored when each review is recorded, together
            with the rules in effect at that time. Changing these settings does not
            rewrite past review records or past monthly reports.
          </span>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-4 w-4" />
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
