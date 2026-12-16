import { Layers } from "lucide-react";

/** Centred card with the logo, for pages used before signing in. */
export function AuthCard({ children }: { children: React.ReactNode }) {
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
          {children}
        </div>
      </div>
    </div>
  );
}
