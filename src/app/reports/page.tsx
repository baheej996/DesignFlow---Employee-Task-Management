import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { CategoryAnalytics } from "@/components/CategoryAnalytics";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { loadTasks } from "@/lib/tasks/load";
import type { Designer } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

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
    if (auth.reason === "designer") {
      redirect("/");
    }
    return <PendingApprovalView email={auth.email} reason={auth.reason} />;
  }

  const [{ tasks }, designersRes] = await Promise.all([
    loadTasks(auth.supabase),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
  ]);

  const designers = (designersRes.data ?? []) as Designer[];

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
    >
      <CategoryAnalytics initialTasks={tasks} initialDesigners={designers} />
    </AppShell>
  );
}
