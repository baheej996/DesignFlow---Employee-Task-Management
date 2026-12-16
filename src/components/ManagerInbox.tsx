"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ErpTaskRequest } from "@/lib/types";

/** How often new work is checked for while the page is visible. */
const AUTO_REFRESH_MS = 2 * 60 * 1000;

interface ManagerInbox {
  /** ERP requests waiting for approval. */
  requests: ErpTaskRequest[];
  loading: boolean;
  error: string | null;
  refresh: () => void;
  removeRequest: (id: string) => void;
  unassignedCount: number;
  /** Lets a page that has the task list keep the badge exact without a request. */
  setUnassignedCount: (count: number) => void;
}

const InboxContext = createContext<ManagerInbox | null>(null);

export const ManagerInboxProvider = InboxContext.Provider;

/** The waiting work shown in the sidebar, shared with the page inside AppShell. */
export function useManagerInbox(): ManagerInbox {
  const inbox = useContext(InboxContext);
  if (!inbox) throw new Error("useManagerInbox must be used inside AppShell.");
  return inbox;
}

// Every page renders its own AppShell, so the last known values are kept here to
// stop the badges from blinking to zero on each navigation. Browser only.
let lastRequests: ErpTaskRequest[] = [];
let lastUnassignedCount = 0;

/** Loads the inbox once for the whole page and keeps it fresh while visible. */
export function useManagerInboxState(enabled: boolean): ManagerInbox {
  const [requests, setRequests] = useState(lastRequests);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [unassignedCount, setCount] = useState(lastUnassignedCount);

  // Bumped when a request is handled, so a check already under way can't bring it back.
  const handledCountRef = useRef(0);
  // Same for the unassigned count, when the page reports a newer one.
  const reportedCountRef = useRef(0);

  const loadRequests = useCallback(async () => {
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
      if (handledCountRef.current === handledAtStart) {
        lastRequests = data.requests;
        setRequests(data.requests);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load ERP requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadUnassignedCount = useCallback(async () => {
    const reportedAtStart = reportedCountRef.current;
    try {
      const response = await fetch("/api/tasks/unassigned-count");
      const data = (await response.json()) as { count?: number };
      if (
        response.ok &&
        typeof data.count === "number" &&
        reportedCountRef.current === reportedAtStart
      ) {
        lastUnassignedCount = data.count;
        setCount(data.count);
      }
    } catch {
      // Keep the last known count; the next check tries again.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    function loadAll() {
      void loadRequests();
      void loadUnassignedCount();
    }
    // Deferred so the first load doesn't set state during the effect itself.
    const timer = window.setTimeout(loadAll, 0);
    // New work also shows up when the manager comes back to this tab.
    function handleVisible() {
      if (document.visibilityState === "visible") loadAll();
    }
    document.addEventListener("visibilitychange", handleVisible);
    const interval = window.setInterval(handleVisible, AUTO_REFRESH_MS);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [enabled, loadRequests, loadUnassignedCount]);

  const refresh = useCallback(() => {
    setLoading(true);
    void loadRequests();
  }, [loadRequests]);

  const removeRequest = useCallback((id: string) => {
    handledCountRef.current += 1;
    lastRequests = lastRequests.filter((r) => r.id !== id);
    setRequests((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const setUnassignedCount = useCallback((count: number) => {
    reportedCountRef.current += 1;
    lastUnassignedCount = count;
    setCount(count);
  }, []);

  return useMemo(
    () => ({
      requests,
      loading,
      error,
      refresh,
      removeRequest,
      unassignedCount,
      setUnassignedCount,
    }),
    [requests, loading, error, refresh, removeRequest, unassignedCount, setUnassignedCount]
  );
}
