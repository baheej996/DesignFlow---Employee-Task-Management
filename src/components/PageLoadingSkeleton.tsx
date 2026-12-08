export function PageLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="h-16 border-b border-slate-200 bg-white" />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="h-8 w-56 rounded-lg bg-slate-200 animate-pulse" />
        <div className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
        <div className="h-72 rounded-2xl border border-slate-200 bg-white animate-pulse" />
      </div>
    </div>
  );
}
