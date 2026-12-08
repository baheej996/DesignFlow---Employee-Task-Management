import { Clock, LogOut, ShieldAlert } from "lucide-react";

export function PendingApprovalView({
  email,
  reason,
}: {
  email?: string;
  reason: "pending_approval" | "missing_profile";
}) {
  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 text-center">
        <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center">
          {reason === "pending_approval" ? (
            <Clock className="h-6 w-6" />
          ) : (
            <ShieldAlert className="h-6 w-6" />
          )}
        </div>
        <h1 className="text-lg font-semibold text-slate-900">
          {reason === "pending_approval"
            ? "Manager Approval Pending"
            : "Manager Profile Not Found"}
        </h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          {reason === "pending_approval"
            ? `Your account (${email || "authenticated user"}) has been created, but an active Manager must approve your access in Design Team → Manager Access.`
            : "Your account does not have a manager profile yet. Run the database migration or contact an active Manager."}
        </p>

        <form action="/auth/signout" method="post" className="mt-6">
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </form>
      </div>
    </div>
  );
}
