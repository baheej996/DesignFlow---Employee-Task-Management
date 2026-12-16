"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Link2, RefreshCw } from "lucide-react";
import { DesignerAvatar } from "./ui/Badges";
import { ErpLoginForm } from "./ErpLoginForm";
import { bestNameMatch } from "@/lib/integrations/vandmark/match";
import type { Designer } from "@/lib/types";

interface ErpEmployee {
  id: string;
  name: string;
  code: string | null;
}

interface ErpStatus {
  configured: boolean;
  connected: boolean;
  employees: ErpEmployee[];
  username: string | null;
  saved: boolean;
  error: string | null;
}

function employeeLabel(e: ErpEmployee) {
  return e.code ? `${e.name} (${e.code})` : e.name;
}

/**
 * Links each designer to the ERP employee they are assigned as when a task is
 * sent to the ERP. The closest name is pre-selected; the manager confirms it.
 */
export function ErpLinksSection({
  designers,
  onDesignerUpdated,
}: {
  designers: Designer[];
  onDesignerUpdated: (designer: Designer) => void;
}) {
  const [status, setStatus] = useState<ErpStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  // Unsaved picks per designer id ("" = no link).
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    fetch("/api/erp/status")
      .then((r) => r.json() as Promise<ErpStatus & { error?: string }>)
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            configured: false,
            connected: false,
            employees: [],
            username: null,
            saved: false,
            error: "Could not check the ERP connection.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const employees = status?.employees ?? [];
  const activeDesigners = designers.filter((d) => d.is_active);

  function currentPick(d: Designer): string {
    if (d.id in picks) return picks[d.id];
    if (d.erp_employee_id) return d.erp_employee_id;
    return bestNameMatch(d.name, employees)?.id ?? "";
  }

  async function saveLink(d: Designer) {
    const id = currentPick(d);
    const employee = employees.find((e) => e.id === id) ?? null;
    setSavingId(d.id);
    setRowError((prev) => ({ ...prev, [d.id]: "" }));
    try {
      const response = await fetch(`/api/designers/${d.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          erpEmployeeId: id || null,
          erpEmployeeName: employee ? employeeLabel(employee) : null,
        }),
      });
      const data = (await response.json()) as { designer?: Designer; error?: string };
      if (!response.ok || !data.designer) {
        throw new Error(data.error || "Failed to save the link.");
      }
      onDesignerUpdated(data.designer);
      setPicks((prev) => {
        const next = { ...prev };
        delete next[d.id];
        return next;
      });
    } catch (err) {
      setRowError((prev) => ({
        ...prev,
        [d.id]: err instanceof Error ? err.message : "Failed to save the link.",
      }));
    } finally {
      setSavingId(null);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link2 className="h-4.5 w-4.5 text-indigo-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Company ERP
            </h2>
            <p className="text-xs text-slate-500">
              Your ERP login, and who each team member is on erp.vandmark.com.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {loading ? (
            <span className="text-xs text-slate-500">Checking ERP…</span>
          ) : status?.connected ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              ERP connected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              <AlertCircle className="h-3.5 w-3.5" />
              {status?.configured ? "ERP login failed" : "ERP not set up"}
            </span>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setReloadKey((k) => k + 1);
            }}
            title="Check the ERP connection again"
            className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {status ? (
        <ErpLoginForm
          username={status.username}
          saved={status.saved}
          onChanged={() => {
            setLoading(true);
            setReloadKey((k) => k + 1);
          }}
        />
      ) : null}

      {!loading && status?.error ? (
        <div className="mx-5 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
          {status.error}
        </div>
      ) : null}

      <div className="divide-y divide-slate-100 mt-2">
        {activeDesigners.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            No active team members.
          </div>
        ) : (
          activeDesigners.map((d) => {
            const pick = currentPick(d);
            const saved = d.erp_employee_id ?? "";
            const changed = pick !== saved;
            const suggested = !saved && pick !== "" && !(d.id in picks);
            return (
              <div
                key={d.id}
                className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex items-center gap-3 sm:w-56 shrink-0">
                  <DesignerAvatar name={d.name} color={d.color_token} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {d.name}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {saved
                        ? `Linked: ${d.erp_employee_name ?? saved}`
                        : "Not linked"}
                    </p>
                  </div>
                </div>

                <div className="flex flex-1 items-center gap-2 min-w-0">
                  <select
                    aria-label={`ERP employee for ${d.name}`}
                    value={pick}
                    disabled={!status?.connected || employees.length === 0}
                    onChange={(e) =>
                      setPicks((prev) => ({ ...prev, [d.id]: e.target.value }))
                    }
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100 disabled:text-slate-400"
                  >
                    <option value="">— Not linked —</option>
                    {saved && !employees.some((e) => e.id === saved) ? (
                      <option value={saved}>{d.erp_employee_name ?? saved}</option>
                    ) : null}
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {employeeLabel(e)}
                      </option>
                    ))}
                  </select>
                  {suggested ? (
                    <span className="shrink-0 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700">
                      Suggested
                    </span>
                  ) : null}
                  <button
                    type="button"
                    disabled={!changed || savingId === d.id || !status?.connected}
                    onClick={() => saveLink(d)}
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {savingId === d.id ? "Saving…" : suggested ? "Confirm" : "Save"}
                  </button>
                </div>
                {rowError[d.id] ? (
                  <p className="text-xs text-rose-600 sm:basis-full">{rowError[d.id]}</p>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
