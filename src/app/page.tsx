import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { DesignerDashboard } from "@/components/DesignerDashboard";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { TasksDashboard } from "@/components/TasksDashboard";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { REVIEW_EVENT_SELECT } from "@/lib/reviews/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  DASHBOARD_HISTORY_DAYS,
  daysAgoDateString,
  loadTasks,
  previousDateString,
} from "@/lib/tasks/load";
import type { Designer, ReviewEvent } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

export default function HomePage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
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
      // RLS limits both queries to this designer's own rows.
      const [tasksRes, eventsRes] = await Promise.all([
        loadTasks(auth.supabase, { designerId: auth.designer.id }),
        fetchAllRows<Record<string, unknown>>(() =>
          auth.supabase
            .from("task_review_events")
            .select(REVIEW_EVENT_SELECT)
            .eq("designer_id", auth.designer.id)
            .order("occurred_at", { ascending: true })
            .order("id", { ascending: true })
        ),
      ]);

      if (tasksRes.error) {
        console.error("Failed to load team member tasks:", tasksRes.error);
      }

      return (
        <AppShell
          renderedAt={getRenderTime()}
          variant="designer"
          managerName={auth.designer.name}
          managerEmail={auth.email}
        >
          <DesignerDashboard
            designer={auth.designer}
            tasks={tasksRes.tasks}
            events={eventsRes.error ? [] : (eventsRes.data as unknown as ReviewEvent[])}
            loadError={tasksRes.error}
          />
        </AppShell>
      );
    }
    return (
      <PendingApprovalView email={auth.email} reason={auth.reason} />
    );
  }

  // Load a recent window; older tasks are fetched on demand by the dashboard.
  const historyStartDate = daysAgoDateString(DASHBOARD_HISTORY_DAYS);

  // Parallel server-side data fetch (no waterfalls)
  const [tasksRes, unassignedRes, designersRes] = await Promise.all([
    loadTasks(auth.supabase, { from: historyStartDate }),
    // Unassigned tasks are always shown, however old they are.
    loadTasks(auth.supabase, { to: previousDateString(historyStartDate), unassigned: true }),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
  ]);

  const loadError = tasksRes.error || designersRes.error?.message || null;

  if (loadError) {
    console.error("Failed to load dashboard data:", {
      tasksError: tasksRes.error,
      designersError: designersRes.error,
    });
  }
  if (unassignedRes.error) {
    console.error("Failed to load older unassigned tasks:", unassignedRes.error);
  }

  const designers = (designersRes.data ?? []) as Designer[];

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
      wide
    >
      <TasksDashboard
        teamName={auth.teamName}
        initialTasks={[...tasksRes.tasks, ...unassignedRes.tasks]}
        initialDesigners={designers}
        initialLoadError={loadError}
        historyStartDate={historyStartDate}
      />
    </AppShell>
  );
}
