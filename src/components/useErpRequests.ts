"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ErpTaskRequest } from "@/lib/types";

/** How often the ERP is checked for new requests while the page is visible. */
const AUTO_REFRESH_MS = 2 * 60 * 1000;

/** ERP requests waiting for approval, kept fresh while the page is visible. */
export function useErpRequests() {
  const [requests, setRequests] = useState<ErpTaskRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Bumped when a request is handled, so a check already under way can't bring it back.
  const handledCountRef = useRef(0);

  const load = useCallback(async () => {
    const handledAtStart = handledCountRef.current;
    try {
      const response = await fetch("/api/erp/requests");
      const data = (await response.json()) as {
        requests?: ErpTaskRequest[];
        error?: string;
      };
      if (!response.ok || !data.requests) {
        throw new Error(data.error || "Could not load ERP requests.");
      }
      if (handledCountRef.current === handledAtStart) setRequests(data.requests);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load ERP requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Deferred so the first load doesn't set state during the effect itself.
    const timer = window.setTimeout(load, 0);
    // New requests also show up when the manager comes back to this tab.
    function handleVisible() {
      if (document.visibilityState === "visible") void load();
    }
    document.addEventListener("visibilitychange", handleVisible);
    const interval = window.setInterval(handleVisible, AUTO_REFRESH_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [load]);

  function refresh() {
    setLoading(true);
    void load();
  }

  function removeRequest(id: string) {
    handledCountRef.current += 1;
    setRequests((prev) => prev.filter((r) => r.id !== id));
  }

  return { requests, loading, error, refresh, removeRequest };
}
