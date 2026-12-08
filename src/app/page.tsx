import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { TasksDashboard } from "@/components/TasksDashboard";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import { getResolvedIntegrationConfig } from "@/lib/integrations/company-site/config";
import type { Designer, TaskItem } from "@/lib/types";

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
    return (
      <PendingApprovalView email={auth.email} reason={auth.reason} />
    );
  }

  // Parallel server-side data fetch (no waterfalls)
  const [tasksRes, designersRes, integrationConfig] = await Promise.all([
    auth.supabase
      .from("tasks")
      .select(TASK_SELECT)
      .order("assigned_date", { ascending: false })
      .order("created_at", { ascending: false }),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    getResolvedIntegrationConfig(auth.supabase),
  ]);

  const loadError =
    tasksRes.error?.message || designersRes.error?.message || null;

  if (loadError) {
    console.error("Failed to load dashboard data:", {
      tasksError: tasksRes.error,
      designersError: designersRes.error,
    });
  }

  const tasks = (tasksRes.data ?? []).map((row) => ({
    ...row,
    designer: Array.isArray(row.designer)
      ? row.designer[0] ?? null
      : row.designer ?? null,
  })) as TaskItem[];

  const designers = (designersRes.data ?? []) as Designer[];

  return (
    <AppShell
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
    >
      <TasksDashboard
        initialTasks={tasks}
        initialDesigners={designers}
        initialLoadError={loadError}
        integrationEnabled={
          integrationConfig.isEnabled &&
          integrationConfig.mode !== "unconfigured"
        }
      />
    </AppShell>
  );
}
