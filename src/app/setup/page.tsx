import { Suspense } from "react";
import { connection } from "next/server";
import { CheckCircle2, Database, KeyRound, Layers, Terminal } from "lucide-react";
import { redirect } from "next/navigation";
import { PageLoadingSkeleton } from "@/components/PageLoadingSkeleton";
import { getSupabaseEnv } from "@/lib/supabase/env";

export default function SetupPage() {
  return (
    <Suspense fallback={<PageLoadingSkeleton />}>
      <SetupContent />
    </Suspense>
  );
}

async function SetupContent() {
  await connection();
  const { isConfigured } = getSupabaseEnv();

  if (isConfigured) {
    redirect("/");
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-10 w-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Connect Your Supabase Project
            </h1>
            <p className="text-sm text-slate-500">
              Complete these 3 steps to activate your DesignFlow Task Management System.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1.5">
              <KeyRound className="h-4 w-4 text-indigo-600" />
              <span>1. Add Supabase credentials to .env.local</span>
            </div>
            <p className="text-xs text-slate-600 mb-3">
              Copy <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">.env.example</code> to{" "}
              <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">.env.local</code> and paste your Project URL and Publishable Key from{" "}
              <span className="font-medium">Supabase Dashboard → Settings → API Keys</span>.
            </p>
            <pre className="text-xs bg-slate-900 text-slate-100 rounded-lg p-3 overflow-x-auto">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxx`}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1.5">
              <Database className="h-4 w-4 text-indigo-600" />
              <span>2. Run the database migration &amp; optional designer seed</span>
            </div>
            <p className="text-xs text-slate-600">
              Open <span className="font-medium">SQL Editor</span> in your Supabase Dashboard and execute{" "}
              <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">
                supabase/migrations/0001_initial_schema.sql
              </code>
              . Optionally run{" "}
              <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">
                supabase/seed.sql
              </code>{" "}
              to preload starter designers.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 mb-1.5">
              <Terminal className="h-4 w-4 text-indigo-600" />
              <span>3. Restart the Next.js server &amp; create your Manager account</span>
            </div>
            <p className="text-xs text-slate-600">
              Restart <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">npm run dev</code>, refresh this page, and sign up as the first Manager. The first registered account is automatically activated as Manager.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            App &amp; modular integration layer ready
          </span>
          <a
            href="/setup"
            className="font-medium text-indigo-600 hover:text-indigo-700"
          >
            Re-check configuration →
          </a>
        </div>
      </div>
    </div>
  );
}
