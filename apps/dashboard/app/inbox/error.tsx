"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";

export default function InboxError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[inbox]", error);
  }, [error]);

  return (
    <section className="flex h-full flex-col items-center justify-center gap-3 bg-background px-6 text-center">
      <h2 className="text-sm font-semibold">Something went wrong</h2>
      <p className="max-w-md text-xs text-muted-foreground">
        {error.message || "Couldn't load the inbox."}
      </p>
      <Button type="button" size="sm" variant="outline" onClick={reset}>
        Try again
      </Button>
    </section>
  );
}
