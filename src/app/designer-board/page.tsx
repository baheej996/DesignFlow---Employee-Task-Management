import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { DesignerBoard } from "@/components/DesignerBoard";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { daysAgoDateString, loadTasks, previousDateString } from "@/lib/tasks/load";
import type { Designer } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

/** Completed tasks are listed this far back; pending ones always are. */
const COMPLETED_DAYS = 30;

export default function DesignerBoardPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <DesignerBoardContent />
    </Suspense>
  );
}

async function DesignerBoardContent() {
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
    return (
      <PendingApprovalView email={auth.email} reason={auth.reason} />
    );
  }

  const recentFrom = daysAgoDateString(COMPLETED_DAYS);
  const [recentRes, olderPendingRes, designersRes] = await Promise.all([
    loadTasks(auth.supabase, { from: recentFrom }),
    loadTasks(auth.supabase, { to: previousDateString(recentFrom), pending: true }),
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
  ]);

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
      wide
    >
      <DesignerBoard
        initialTasks={[...recentRes.tasks, ...olderPendingRes.tasks]}
        designers={(designersRes.data ?? []) as Designer[]}
        completedDays={COMPLETED_DAYS}
        loadError={
          recentRes.error || olderPendingRes.error || designersRes.error?.message || null
        }
      />
    </AppShell>
  );
}
