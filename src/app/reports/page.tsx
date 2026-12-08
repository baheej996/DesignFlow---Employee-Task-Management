import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CategoryAnalytics } from "@/components/CategoryAnalytics";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { TASK_SELECT } from "@/lib/tasks/select";
import type { Designer, TaskItem } from "@/lib/types";

export default function ReportsPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <ReportsContent />
    </Suspense>
  );
}

async function ReportsContent() {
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

  const [tasksRes, designersRes] = await Promise.all([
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
  ]);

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
      <CategoryAnalytics initialTasks={tasks} initialDesigners={designers} />
    </AppShell>
  );
}
