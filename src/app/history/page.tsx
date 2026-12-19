import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { HistoryView } from "@/components/HistoryView";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import type { TaskActivity } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

/** History is kept for two days; the page shows today and yesterday. */
const HISTORY_MS = 2 * 24 * 60 * 60 * 1000;

export default function HistoryPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <HistoryContent />
    </Suspense>
  );
}

async function HistoryContent() {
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

  const renderedAt = getRenderTime();
  // The database keeps only the team's own entries visible to this lead.
  const { data, error } = await auth.supabase
    .from("task_activity")
    .select(
      "id, task_id, action, task_label, designer_name, previous_designer_name, changes, occurred_at"
    )
    .gte("occurred_at", new Date(renderedAt - HISTORY_MS).toISOString())
    .order("occurred_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(2000);

  if (error) {
    console.error("Failed to load task history:", error);
  }

  return (
    <AppShell
      renderedAt={renderedAt}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
    >
      <HistoryView
        entries={(data ?? []) as TaskActivity[]}
        loadError={error?.message ?? null}
      />
    </AppShell>
  );
}
