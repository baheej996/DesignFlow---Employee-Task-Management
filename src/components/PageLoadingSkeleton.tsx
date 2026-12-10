export function PageLoadingSkeleton() {
  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50">
      <div className="hidden md:block w-64 shrink-0 border-r border-slate-200 bg-white" />
      <div className="md:hidden h-14 border-b border-slate-200 bg-white" />
      <div className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="h-8 w-56 rounded-lg bg-slate-200 animate-pulse" />
          <div className="h-44 rounded-2xl border border-slate-200 bg-white animate-pulse" />
          <div className="h-72 rounded-2xl border border-slate-200 bg-white animate-pulse" />
        </div>
      </div>
    </div>
  );
}
