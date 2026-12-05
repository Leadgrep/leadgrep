export function PageLoading() {
  return (
    <div className="animate-pulse space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-48 rounded-lg bg-muted" />
      <div className="h-4 w-80 rounded bg-muted" />
      <div className="h-40 rounded-xl bg-muted" />
    </div>
  );
}
