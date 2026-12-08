"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Lock,
  Save,
  ShieldAlert,
  Terminal,
  X,
} from "lucide-react";
import type {
  BrowserWorkflowSelectors,
  FieldMappingConfig,
  IntegrationAuthType,
  IntegrationConfigPublic,
  IntegrationLogItem,
  IntegrationMode,
} from "@/lib/types";

interface IntegrationSettingsProps {
  initialConfig: IntegrationConfigPublic;
  initialLogs: IntegrationLogItem[];
}

export function IntegrationSettings({
  initialConfig,
  initialLogs,
}: IntegrationSettingsProps) {
  const [mode, setMode] = useState<IntegrationMode>(initialConfig.mode);
  const [isEnabled, setIsEnabled] = useState<boolean>(
    initialConfig.is_enabled
  );
  const [targetUrl, setTargetUrl] = useState<string>(
    initialConfig.target_url ?? ""
  );
  const [httpMethod, setHttpMethod] = useState<"POST" | "PUT">(
    initialConfig.http_method
  );
  const [authType, setAuthType] = useState<IntegrationAuthType>(
    initialConfig.auth_type
  );
  const [authHeaderName, setAuthHeaderName] = useState<string>(
    initialConfig.auth_header_name || "Authorization"
  );
  const [authSecret, setAuthSecret] = useState<string>("");
  const [hasStoredSecret, setHasStoredSecret] = useState<boolean>(
    initialConfig.has_auth_secret
  );
  const [clearSecret, setClearSecret] = useState<boolean>(false);

  const [fieldMapping, setFieldMapping] = useState<FieldMappingConfig>(
    initialConfig.field_mapping
  );
  const [selectors, setSelectors] = useState<BrowserWorkflowSelectors>(
    initialConfig.workflow_selectors
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/integrations/company-site", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          is_enabled: mode !== "unconfigured" && isEnabled,
          target_url: targetUrl.trim() || null,
          http_method: httpMethod,
          auth_type: authType,
          auth_header_name: authHeaderName.trim() || "Authorization",
          auth_secret: authSecret.trim() || undefined,
          clear_auth_secret: clearSecret,
          field_mapping: fieldMapping,
          workflow_selectors: selectors,
        }),
      });

      const data = (await response.json()) as {
        config?: IntegrationConfigPublic;
        error?: string;
      };

      if (!response.ok || !data.config) {
        throw new Error(data.error || "Failed to save integration settings.");
      }

      setHasStoredSecret(data.config.has_auth_secret);
      setAuthSecret("");
      setClearSecret(false);
      setFeedback({
        tone: "success",
        text: "Integration settings saved. Newly added tasks will use this configuration.",
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Failed to save integration settings.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
          Existing Company Website Integration
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Modular create-only bridge that forwards newly added tasks (Date,
          Designer, Work Description, Work Priority) to your existing website.
        </p>
      </div>

      {/* Guardrail Notice */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 sm:p-5 flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="text-xs sm:text-sm text-indigo-950 space-y-1">
          <p className="font-semibold">Strict Create-Only &amp; Anti-Duplicate Guarantees</p>
          <ul className="list-disc pl-4 space-y-0.5 text-indigo-900/90 text-xs">
            <li>
              Only <strong>new task creation</strong> is transmitted to the
              existing company website.
            </li>
            <li>
              Editing, reassigning, completing, or deleting tasks in DesignFlow
              never modifies or deletes tasks on the existing company website.
            </li>
            <li>
              Every task carries a unique{" "}
              <code className="bg-white/70 px-1 rounded">idempotencyKey</code>{" "}
              protected by a database unique index so retries never create
              duplicates.
            </li>
          </ul>
        </div>
      </div>

      {initialConfig.env_override_active ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <strong>Environment Override Active:</strong>{" "}
          <code>COMPANY_SITE_TARGET_URL</code> is set in environment variables
          and takes precedence over database URL/auth settings.
        </div>
      ) : null}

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

      {/* Configuration Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-2xl shadow-xs p-5 sm:p-6 space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="integration-mode"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Integration Adapter Mode
            </label>
            <select
              id="integration-mode"
              value={mode}
              onChange={(e) => {
                const next = e.target.value as IntegrationMode;
                setMode(next);
                if (next !== "unconfigured") setIsEnabled(true);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            >
              <option value="unconfigured">
                Not Configured Yet (Local Dashboard Only)
              </option>
              <option value="rest_api">
                REST API / Webhook Endpoint (Recommended)
              </option>
              <option value="browser_workflow">
                Browser Automation Workflow (Form Submission)
              </option>
            </select>
          </div>

          <div className="flex items-end pb-1">
            <label className="w-full flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={mode !== "unconfigured" && isEnabled}
                disabled={mode === "unconfigured"}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs sm:text-sm font-medium">
                Automatically create task on existing website when adding new
                tasks
              </span>
            </label>
          </div>
        </div>

        {mode !== "unconfigured" ? (
          <>
            <div className="border-t border-slate-200 pt-5 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label
                  htmlFor="target-url"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  {mode === "rest_api"
                    ? "Existing Website Task Creation API URL"
                    : "Existing Website URL"}
                </label>
                <input
                  id="target-url"
                  type="url"
                  value={targetUrl}
                  onChange={(e) => setTargetUrl(e.target.value)}
                  placeholder={
                    mode === "rest_api"
                      ? "https://company-portal.example.com/api/tasks"
                      : "https://company-portal.example.com/tasks/new"
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {mode === "rest_api" ? (
                <div>
                  <label
                    htmlFor="http-method"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    HTTP Method
                  </label>
                  <select
                    id="http-method"
                    value={httpMethod}
                    onChange={(e) =>
                      setHttpMethod(e.target.value as "POST" | "PUT")
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="POST">POST (Create Resource)</option>
                    <option value="PUT">PUT</option>
                  </select>
                </div>
              ) : null}
            </div>

            {/* Authentication Config */}
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <Lock className="h-3.5 w-3.5" />
                <span>Authentication Method</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="auth-type"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Auth Type
                  </label>
                  <select
                    id="auth-type"
                    value={authType}
                    onChange={(e) =>
                      setAuthType(e.target.value as IntegrationAuthType)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    <option value="none">None / Public Internal Network</option>
                    <option value="bearer">Bearer Token</option>
                    <option value="api_key_header">API Key Header</option>
                    <option value="basic">Basic Auth (user:password)</option>
                    <option value="custom_header">Custom Header Value</option>
                  </select>
                </div>

                {authType !== "none" ? (
                  <>
                    <div>
                      <label
                        htmlFor="auth-header"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Header Name
                      </label>
                      <input
                        id="auth-header"
                        type="text"
                        value={authHeaderName}
                        onChange={(e) => setAuthHeaderName(e.target.value)}
                        placeholder="Authorization or X-API-Key"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="auth-secret"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Token / Secret{" "}
                        {hasStoredSecret ? (
                          <span className="text-emerald-600">(Saved)</span>
                        ) : null}
                      </label>
                      <input
                        id="auth-secret"
                        type="password"
                        value={authSecret}
                        onChange={(e) => {
                          setAuthSecret(e.target.value);
                          setClearSecret(false);
                        }}
                        placeholder={
                          hasStoredSecret
                            ? "•••••••• (leave blank to keep)"
                            : "Enter token or user:pass"
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
                      />
                      {hasStoredSecret ? (
                        <label className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] text-slate-500 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={clearSecret}
                            onChange={(e) => setClearSecret(e.target.checked)}
                          />
                          Clear stored secret
                        </label>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            </div>

            {mode === "rest_api" ? (
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  JSON Payload Field Mapping
                </div>
                <p className="text-xs text-slate-500">
                  Map DesignFlow fields to the exact property names expected by
                  your existing website&apos;s task creation API.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {(
                    [
                      ["date", "Date Key"],
                      ["designer", "Designer Key"],
                      ["description", "Description Key"],
                      ["priority", "Priority Key"],
                      ["idempotencyKey", "Idempotency Key"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {label}
                      </label>
                      <input
                        type="text"
                        value={fieldMapping[key]}
                        onChange={(e) =>
                          setFieldMapping((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="border-t border-slate-200 pt-5 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Browser Form Workflow Selectors
                </div>
                <p className="text-xs text-slate-500">
                  Provide CSS selectors for your existing website&apos;s Create
                  Task form. Requires{" "}
                  <code className="bg-slate-100 px-1 rounded">
                    COMPANY_SITE_BROWSER_WORKER_URL
                  </code>{" "}
                  configured in server environment variables.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(
                    [
                      ["createTaskUrl", "Create Task Page URL"],
                      ["dateSelector", "Date Input Selector"],
                      ["designerSelector", "Designer Select Selector"],
                      ["descriptionSelector", "Description Input Selector"],
                      ["prioritySelector", "Priority Select Selector"],
                      ["submitTaskSelector", "Submit Button Selector"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        {label}
                      </label>
                      <input
                        type="text"
                        value={selectors[key] ?? ""}
                        onChange={(e) =>
                          setSelectors((prev) => ({
                            ...prev,
                            [key]: e.target.value,
                          }))
                        }
                        placeholder={
                          key === "createTaskUrl"
                            ? "https://..."
                            : `e.g. #task-${key.replace("Selector", "")}`
                        }
                        className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-slate-800"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : null}

        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? "Saving..." : "Save Integration Settings"}</span>
          </button>
        </div>
      </form>

      {/* Sync Activity Log */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center gap-2">
          <Terminal className="h-4.5 w-4.5 text-slate-500" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Create-Only Sync Activity Log
            </h2>
            <p className="text-xs text-slate-500">
              Latest 50 external task creation attempts and duplicate-prevention
              events.
            </p>
          </div>
        </div>

        {initialLogs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No sync events recorded yet. Add a task from the dashboard to see
            integration logs here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pl-5 pr-3">Timestamp</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Idempotency Key</th>
                  <th className="py-2.5 pl-3 pr-5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {initialLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pl-5 pr-3 whitespace-nowrap text-slate-600">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      {log.adapter_mode}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 font-medium ${
                          log.status === "synced"
                            ? "bg-emerald-50 text-emerald-700"
                            : log.status === "failed"
                            ? "bg-rose-50 text-rose-700"
                            : log.status === "duplicate_prevented"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      {log.idempotency_key.slice(0, 8)}…
                    </td>
                    <td className="py-2.5 pl-3 pr-5 text-slate-600">
                      {log.external_task_id
                        ? `External ID: ${log.external_task_id}`
                        : log.error_message || "Recorded"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
