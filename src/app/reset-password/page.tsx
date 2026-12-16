import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { ResetForm } from "./ResetForm";

// The address holds a private reset token, so never pass it on to other sites.
export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

type SearchParams = Promise<{ token_hash?: string | string[] }>;

/** Opened from the "reset password" email. */
export default function ResetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AuthCard>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
        <Reset searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function Reset({ searchParams }: { searchParams: SearchParams }) {
  const { token_hash: tokenHash } = await searchParams;
  return <ResetForm tokenHash={typeof tokenHash === "string" ? tokenHash : ""} />;
}
