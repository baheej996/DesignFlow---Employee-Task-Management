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
  REVIEW_EVENT_SELECT,
} from "@/lib/reviews/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadTasks } from "@/lib/tasks/load";
import type { Designer, ReviewEvent } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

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
    if (auth.reason === "designer") {
      redirect("/");
    }
    return <PendingApprovalView email={auth.email} reason={auth.reason} />;
  }

  const [tasksRes, designersRes, eventsRes, settingsRes] = await Promise.all([
    loadTasks(auth.supabase),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    fetchAllRows<Record<string, unknown>>(() =>
      auth.supabase
        .from("task_review_events")
        .select(REVIEW_EVENT_SELECT)
        .order("occurred_at", { ascending: true })
        .order("id", { ascending: true })
    ),
    loadPerformanceSettings(auth.supabase),
  ]);

  const loadError = eventsRes.error
    ? isMissingReviewSchema(eventsRes.error)
      ? MIGRATION_HINT
      : eventsRes.error.message
    : tasksRes.error || designersRes.error?.message || null;

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
    >
      <PerformanceReport
        tasks={tasksRes.tasks}
        designers={(designersRes.data ?? []) as Designer[]}
        events={eventsRes.data as unknown as ReviewEvent[]}
        settings={settingsRes.settings}
        loadError={loadError}
      />
    </AppShell>
  );
}
