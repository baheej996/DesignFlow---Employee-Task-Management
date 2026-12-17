import { Suspense } from "react";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { TeamsAdmin } from "@/components/TeamsAdmin";
import { getAuthorizedManager } from "@/lib/auth/require-manager";
import type { LeadInvite, ManagerProfile, Team } from "@/lib/types";
import { getRenderTime } from "@/lib/render-time";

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

  const [teamsRes, managersRes, invitesRes, membersRes] = await Promise.all([
    auth.supabase.from("teams").select("id, name, created_at").order("created_at"),
    auth.supabase
      .from("managers")
      .select("user_id, email, full_name, is_active, team_id, is_owner, created_at")
      .order("created_at", { ascending: true }),
    auth.supabase
      .from("lead_invites")
      .select("id, token, email, full_name, team_id, expires_at")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true }),
    auth.supabase.rpc("member_account_ids"),
  ]);
  // Team members who signed up early look like waiting leads; they need no approval.
  const memberIds = new Set((membersRes.data ?? []) as string[]);
  const managers = ((managersRes.data ?? []) as ManagerProfile[]).filter(
    (m) => !memberIds.has(m.user_id)
  );

  return (
    <AppShell
      renderedAt={getRenderTime()}
      managerName={auth.manager.full_name || "Manager"}
      managerEmail={auth.manager.email || auth.email}
      teamName={auth.teamName}
      isOwner
    >
      <TeamsAdmin
        initialTeams={(teamsRes.data ?? []) as Team[]}
        initialManagers={managers}
        initialInvites={(invitesRes.data ?? []) as LeadInvite[]}
        loadError={
          [teamsRes, managersRes, invitesRes, membersRes].find((r) => r.error)?.error?.message ??
          null
        }
      />
    </AppShell>
  );
}
