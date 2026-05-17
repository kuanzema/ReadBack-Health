export default function ThreadLoading() {
  return (
    <section className="flex h-full flex-col bg-background">
      <div className="shrink-0 border-b border-border/70 px-6 py-4">
        <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
        <div className="mt-2 h-2.5 w-24 animate-pulse rounded bg-muted/70" />
      </div>
      <div className="flex flex-1 flex-col gap-4 px-6 py-6">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="flex items-start gap-3">
              <div className="h-8 w-8 animate-pulse rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-40 animate-pulse rounded bg-muted" />
                <div className="h-2.5 w-32 animate-pulse rounded bg-muted/70" />
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <div className="h-2.5 w-11/12 animate-pulse rounded bg-muted/60" />
              <div className="h-2.5 w-10/12 animate-pulse rounded bg-muted/60" />
              <div className="h-2.5 w-9/12 animate-pulse rounded bg-muted/60" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
