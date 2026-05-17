import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function MemoryCardSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Supermemory Recall</CardTitle>
          <div className="h-4 w-12 animate-pulse rounded bg-muted" />
        </div>
        <p className="mt-1 text-xs text-muted-foreground">Loading patient memory…</p>
      </CardHeader>
      <CardContent className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="border-l-2 border-muted pl-3">
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            <div className="mt-2 h-3 w-full animate-pulse rounded bg-muted" />
            <div className="mt-1 h-3 w-4/5 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
