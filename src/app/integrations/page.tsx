import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { IntegrationSettings } from "@/components/IntegrationSettings";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import {
  getResolvedIntegrationConfig,
  toPublicIntegrationConfig,
} from "@/lib/integrations/company-site/config";
import type { IntegrationLogItem } from "@/lib/types";

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <IntegrationsContent />
    </Suspense>
  );
}

async function IntegrationsContent() {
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

  const [config, logsRes] = await Promise.all([
    getResolvedIntegrationConfig(auth.supabase),
    auth.supabase
      .from("integration_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);

  return (
    <AppShell
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
    >
      <IntegrationSettings
        initialConfig={toPublicIntegrationConfig(config)}
        initialLogs={(logsRes.data ?? []) as IntegrationLogItem[]}
      />
    </AppShell>
  );
}
