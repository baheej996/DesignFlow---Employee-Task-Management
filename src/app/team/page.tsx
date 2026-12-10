import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { PendingApprovalView } from "@/components/PendingApprovalView";
import { TeamManager } from "@/components/TeamManager";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import type { Designer, ManagerProfile } from "@/lib/types";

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

  const [designersRes, managersRes] = await Promise.all([
    auth.supabase
      .from("designers")
      .select("*")
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    auth.supabase
      .from("managers")
      .select("user_id, email, full_name, is_active, created_at")
      .order("created_at", { ascending: true }),
  ]);

  return (
    <AppShell
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
    >
      <TeamManager
        initialDesigners={(designersRes.data ?? []) as Designer[]}
        initialManagers={(managersRes.data ?? []) as ManagerProfile[]}
        currentManagerId={auth.userId}
      />
    </AppShell>
  );
}
