import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { TeamsAdmin } from "@/components/TeamsAdmin";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import type { ManagerProfile, Team } from "@/lib/types";

export default function TeamsPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <TeamsContent />
    </Suspense>
  );
}

async function TeamsContent() {
  await connection();
  const auth = await getAuthorizedManager();

  // The home page explains every other state (pending, member view, setup).
  if (!auth.authorized || !auth.manager.is_owner) {
    redirect("/");
  }

  const [teamsRes, managersRes] = await Promise.all([
    auth.supabase.from("teams").select("id, name, created_at").order("created_at"),
    auth.supabase
      .from("managers")
      .select("user_id, email, full_name, is_active, team_id, is_owner, created_at")
      .order("created_at", { ascending: true }),
  ]);

  return (
    <AppShell
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner
    >
      <TeamsAdmin
        initialTeams={(teamsRes.data ?? []) as Team[]}
        initialManagers={(managersRes.data ?? []) as ManagerProfile[]}
        loadError={teamsRes.error?.message || managersRes.error?.message || null}
      />
    </AppShell>
  );
}
