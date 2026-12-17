import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { PerformanceSettingsForm } from "@/components/PerformanceSettingsForm";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { loadPerformanceSettings } from "@/lib/reviews/server";
import { getRenderTime } from "@/lib/render-time";

export default function PerformanceSettingsPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <PerformanceSettingsContent />
    </Suspense>
  );
}

async function PerformanceSettingsContent() {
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

  const { settings, error } = await loadPerformanceSettings(auth.supabase);

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
    >
      <PerformanceSettingsForm initialSettings={settings} loadError={error} />
    </AppShell>
  );
}
