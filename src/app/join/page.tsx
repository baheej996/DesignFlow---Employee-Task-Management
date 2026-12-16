import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Layers } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { JoinForm } from "./JoinForm";

// The address holds a private invitation, so never pass it on to other sites.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

type SearchParams = Promise<{ invite?: string | string[]; created?: string | string[] }>;

/** Where an invited team lead chooses a password. */
export default function JoinPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="flex items-center justify-center gap-2.5 mb-8">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
            <Layers className="h-5 w-5" />
          </div>
          <span className="text-lg font-semibold text-slate-900 tracking-tight">DesignFlow</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
          <Suspense fallback={<p className="text-sm text-slate-500">Opening your invitation…</p>}>
            <Invitation searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function Invitation({ searchParams }: { searchParams: SearchParams }) {
  const { invite: raw, created } = await searchParams;
  if (created) {
    return (
      <>
        <h1 className="text-base font-semibold text-slate-900">Almost done: check your email</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your account has been created. Open the confirmation email we sent you and click the link
          in it, then sign in with the password you chose. If it isn&apos;t in your inbox, look in
          the spam folder.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-block text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          Go to sign in
        </Link>
      </>
    );
  }

  const token = typeof raw === "string" ? raw : "";
  const supabase = await createClient();

  const { data: session } = await supabase.auth.getClaims();
  if (session?.claims) {
    return (
      <>
        <h1 className="text-base font-semibold text-slate-900">You&apos;re already signed in</h1>
        <p className="mt-2 text-sm text-slate-600">
          This browser is signed in as {String(session.claims.email ?? "another account")}. The
          link is for the invited team lead: send it to them, or sign out to use it here.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          Go to the dashboard
        </Link>
      </>
    );
  }

  const { data, error } = await supabase.rpc("get_lead_invite", { p_token: token });
  if (error) {
    return (
      <p role="alert" className="text-sm text-rose-700">
        Could not check your invitation. Please refresh the page to try again.
      </p>
    );
  }
  const invite = (
    data as { email: string; full_name: string; team_name: string }[] | null
  )?.[0];
  if (!invite) {
    return (
      <>
        <h1 className="text-base font-semibold text-slate-900">This link doesn&apos;t work</h1>
        <p className="mt-2 text-sm text-slate-600">
          It has expired, was cancelled or was already used. If you already have an account, sign
          in. Otherwise, ask for a new link.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-block text-sm font-medium text-indigo-700 hover:text-indigo-900"
        >
          Go to sign in
        </Link>
      </>
    );
  }

  return (
    <>
      <h1 className="text-base font-semibold text-slate-900">Welcome, {invite.full_name}</h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        You&apos;ve been invited to lead {invite.team_name}. Choose a password to get started.
      </p>
      <JoinForm invite={token} email={invite.email} />
    </>
  );
}
