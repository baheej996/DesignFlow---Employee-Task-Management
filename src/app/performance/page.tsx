import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { PerformanceReport } from "@/components/PerformanceReport";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  isMissingReviewSchema,
  loadPerformanceSettings,
  MIGRATION_HINT,
  normalizeTask,
  REVIEW_EVENT_SELECT,
} from "@/lib/reviews/server";
import { TASK_SELECT } from "@/lib/tasks/select";
import type { Designer, ReviewEvent } from "@/lib/types";

export default function PerformancePage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <PerformanceContent />
    </Suspense>
  );
}

async function PerformanceContent() {
  await connection();
  const auth = await getAuthorizedManager();

  if (!auth.authorized) {
    if (auth.reason === "not_configured") {
      redirect("/setup");
    }
    if (auth.reason === "unauthenticated") {
      redirect("/login");
    }
    return <PendingApprovalView email={auth.email} reason={auth.reason} />;
  }

  const [tasksRes, designersRes, eventsRes, settingsRes] = await Promise.all([
    auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .order("assigned_date", { ascending: false }),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    auth.supabase
      .from("task_review_events")
      .select(REVIEW_EVENT_SELECT)
      .order("occurred_at", { ascending: true }),
    loadPerformanceSettings(auth.supabase),
  ]);

  const loadError = eventsRes.error
    ? isMissingReviewSchema(eventsRes.error)
      ? MIGRATION_HINT
      : eventsRes.error.message
    : tasksRes.error?.message || designersRes.error?.message || null;

  return (
    <AppShell
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
    >
      <PerformanceReport
        tasks={(tasksRes.data ?? []).map((row) =>
          normalizeTask(row as Record<string, unknown>)
        )}
        designers={(designersRes.data ?? []) as Designer[]}
        events={(eventsRes.data ?? []) as ReviewEvent[]}
        settings={settingsRes.settings}
        loadError={loadError}
      />
    </AppShell>
  );
}
