"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { formatReportDate } from "@/lib/pdf/daily-work-report";
import type { PortalSendResult } from "@/lib/types";

/** Sends the daily report PDF to the Team Portal, after asking for confirmation. */
export function SendToPortal({
  date,
  taskCount,
  blockedReason,
  disabled,
  getPdfBase64,
  onBusyChange,
}: {
  date: string;
  taskCount: number;
  /** Why this report can't be sent, or null when it can. */
  blockedReason: string | null;
  disabled: boolean;
  getPdfBase64: () => Promise<string>;
  onBusyChange: (busy: boolean) => void;
}) {
  const [step, setStep] = useState<"idle" | "confirm" | "sending">("idle");
  const [message, setMessage] = useState<{ tone: "ok" | "warn" | "error"; text: string } | null>(
    null
  );

  async function send() {
    setStep("sending");
    setMessage(null);
    onBusyChange(true);
    try {
      const pdf = await getPdfBase64();
      let response: Response;
      try {
        response = await fetch("/api/reports/portal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date, pdf }),
        });
      } catch {
        throw new Error("The connection was lost. Check the portal before sending again.");
      }
      const result = (await response.json().catch(() => ({}))) as PortalSendResult & {
        error?: string;
      };
      if (!response.ok) {
        throw new Error(
          result.error || "Something went wrong. Check the portal before sending again."
        );
      }

      const recorded = `${result.leadName || "unknown lead"}, ${result.reportDate || "unknown date"}, ${result.itemCount} item${result.itemCount === 1 ? "" : "s"}`;
      if (result.status === "duplicate") {
        setMessage({
          tone: "warn",
          text: `The portal already has this report, so nothing was changed there (${recorded}).`,
        });
      } else if (result.reportDate !== date) {
        setMessage({
          tone: "warn",
          text: `Sent, but the portal recorded a different date. Please check it there (${recorded}).`,
        });
      } else {
        setMessage({ tone: "ok", text: `Sent to the Team Portal (${recorded}).` });
      }
    } catch (err) {
      setMessage({
        tone: "error",
        text: err instanceof Error ? err.message : "The report could not be sent.",
      });
    } finally {
      setStep("idle");
      onBusyChange(false);
    }
  }

  const tones = {
    ok: "text-emerald-700",
    warn: "text-amber-800",
    error: "text-rose-700",
  };
  const asking = step !== "idle" && !blockedReason;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 sm:px-6 py-2.5 sm:py-3 border-t border-slate-200 bg-slate-50 shrink-0">
      <div
        className={`min-w-0 flex-1 basis-56 text-xs sm:text-sm ${
          message || asking || blockedReason ? "" : "max-sm:hidden"
        }`}
      >
        {message ? (
          <p role={message.tone === "error" ? "alert" : "status"} className={tones[message.tone]}>
            {message.text}
          </p>
        ) : null}
        {asking ? (
          <p className="font-medium text-slate-900">
            Send the {formatReportDate(date)} report with {taskCount} completed task
            {taskCount === 1 ? "" : "s"} to the Team Portal?
          </p>
        ) : blockedReason ? (
          <p className="text-slate-600">{blockedReason}</p>
        ) : message ? null : (
          <p className="text-slate-600">Share a copy of this report with the Team Portal.</p>
        )}
      </div>
      <div className="flex items-center gap-2 sm:ml-auto max-sm:w-full">
        {asking ? (
          <button
            type="button"
            disabled={step === "sending"}
            onClick={() => setStep("idle")}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            Not now
          </button>
        ) : null}
        <button
          type="button"
          disabled={disabled || Boolean(blockedReason) || step === "sending"}
          onClick={() => {
            if (asking) {
              void send();
            } else {
              setMessage(null);
              setStep("confirm");
            }
          }}
          // The Team Portal's own button colours.
          className="inline-flex items-center justify-center gap-1.5 max-sm:flex-1 rounded-full bg-linear-135 from-[#ff1e38] to-[#ff6b1a] px-4.5 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-[0_6px_16px_rgba(255,30,56,0.22)] hover:shadow-[0_8px_22px_rgba(255,30,56,0.3)] hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ff1e38] disabled:opacity-50 disabled:shadow-none transition cursor-pointer disabled:cursor-default"
        >
          <Send className="h-3.5 w-3.5" />
          <span>
            {step === "sending" ? "Sending..." : asking ? "Yes, send" : "Send to Team Portal"}
          </span>
        </button>
      </div>
    </div>
  );
}
