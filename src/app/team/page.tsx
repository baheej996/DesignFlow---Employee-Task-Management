import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { TeamManager } from "@/components/TeamManager";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import { getPageLockState } from "@/lib/page-lock";
import type { Designer } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

export default function TeamPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <TeamContent />
    </Suspense>
  );
}

async function TeamContent() {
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

  const [designersRes, lockState] = await Promise.all([
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    getPageLockState(auth.supabase, undefined),
  ]);

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner={auth.manager.is_owner}
    >
      <TeamManager
        initialDesigners={(designersRes.data ?? []) as Designer[]}
        hasPageCode={lockState !== "none"}
      />
    </AppShell>
  );
}
