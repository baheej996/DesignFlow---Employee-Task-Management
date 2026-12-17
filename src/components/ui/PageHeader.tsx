import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/** Title of a page opened from the dashboard, with a link back to it (phones use the bottom bar). */
export function PageHeader({
  title,
  description,
  error,
  hideDescriptionOnPhones = false,
}: {
  title: string;
  description: string;
  error?: string | null;
  hideDescriptionOnPhones?: boolean;
}) {
  return (
    <div>
      <Link
        href="/"
        className="max-md:hidden inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-indigo-700"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Task Dashboard
      </Link>
      <h1 className="md:mt-2 text-2xl font-semibold text-slate-900 tracking-tight">{title}</h1>
      <p
        className={`text-sm text-slate-500 mt-0.5 ${hideDescriptionOnPhones ? "max-md:hidden" : ""}`}
      >{description}</p>
      {error ? (
        <p
          role="alert"
          className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
        >
          Failed to load from Supabase: {error}
        </p>
      ) : null}
    </div>
  );
}
