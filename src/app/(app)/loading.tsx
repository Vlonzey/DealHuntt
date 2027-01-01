export default function AppLoading() {
  return (
    <div className="space-y-5" role="status" aria-live="polite" aria-busy="true">
      <div className="space-y-2.5">
        <div className="skeleton h-5 w-28" />
        <div className="skeleton h-9 w-72 max-w-full" />
        <div className="skeleton h-4 w-full max-w-xl" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card p-4">
            <div className="skeleton h-3.5 w-20" />
            <div className="skeleton mt-3 h-8 w-28" />
            <div className="skeleton mt-3 h-3 w-36 max-w-full" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="card overflow-hidden">
            <div className="skeleton aspect-square w-full rounded-none" />
            <div className="space-y-2 p-4">
              <div className="skeleton h-3.5 w-16" />
              <div className="skeleton h-4 w-full" />
              <div className="skeleton h-4 w-2/3" />
              <div className="skeleton mt-2 h-6 w-24" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading page content</span>
    </div>
  );
}
