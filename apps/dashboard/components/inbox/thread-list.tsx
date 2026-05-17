"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { ScrollArea } from "@/components/ui/scroll-area";
import type { FolderKey, InboxThreadSummary } from "@/lib/agentmail";

import { ThreadListItem } from "./thread-list-item";

interface Props {
  inboxAddress: string;
}

interface ListResponse {
  threads: InboxThreadSummary[];
  nextCursor: string | null;
}

const POLL_MS = 30_000;
const FOCUS_DEBOUNCE_MS = 10_000;

export function ThreadList({ inboxAddress }: Props) {
  const params = useSearchParams();
  const folder: FolderKey = params.get("folder") === "sent" ? "sent" : "inbox";

  const [threads, setThreads] = useState<InboxThreadSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lastFetchRef = useRef(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const response = await fetch(
          `/api/agentmail/threads?folder=${folder}`,
          { signal, cache: "no-store" },
        );
        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(
            typeof body.message === "string"
              ? body.message
              : `Failed to load threads (${response.status})`,
          );
        }
        const data = (await response.json()) as ListResponse;
        lastFetchRef.current = Date.now();
        setThreads(data.threads);
        setError(null);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Failed to load threads");
      }
    },
    [folder],
  );

  useEffect(() => {
    const controller = new AbortController();
    setThreads(null);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);

    function onVisibility() {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastFetchRef.current > FOCUS_DEBOUNCE_MS
      ) {
        void load();
      }
    }

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load]);

  const title = folder === "sent" ? "Sent" : "Inbox";
  const subtitle = folder === "sent" ? "Outgoing mail" : "All conversations";

  return (
    <aside className="flex h-full w-full min-w-0 flex-col border-r border-border/70 bg-sidebar">
      <header className="flex items-baseline justify-between border-b border-border/70 px-4 py-3">
        <div className="flex flex-col">
          <h2 className="text-[13px] font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            {subtitle}
          </p>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {threads?.length ?? 0}
        </span>
      </header>
      <ScrollArea className="flex-1">
        {error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : threads === null ? (
          <ListSkeleton />
        ) : threads.length === 0 ? (
          <EmptyState folder={folder} />
        ) : (
          <ul className="space-y-0.5 p-2">
            {threads.map((thread) => (
              <li key={thread.threadId}>
                <ThreadListItem thread={thread} inboxAddress={inboxAddress} />
              </li>
            ))}
          </ul>
        )}
      </ScrollArea>
    </aside>
  );
}

function ListSkeleton() {
  return (
    <ul className="space-y-2 p-3">
      {Array.from({ length: 8 }).map((_, i) => (
        <li key={i} className="space-y-1 rounded-lg p-2">
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-2.5 w-1/2 animate-pulse rounded bg-muted/70" />
          <div className="h-2.5 w-3/4 animate-pulse rounded bg-muted/50" />
        </li>
      ))}
    </ul>
  );
}

function EmptyState({ folder }: { folder: FolderKey }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <p className="text-sm font-medium text-foreground">
        {folder === "sent" ? "Nothing sent yet" : "Inbox zero"}
      </p>
      <p className="text-xs text-muted-foreground">
        {folder === "sent"
          ? "Compose a message to see it here."
          : "New conversations will appear here as they arrive."}
      </p>
    </div>
  );
}

function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <p className="text-sm font-medium text-foreground">Couldn't load mail</p>
      <p className="text-xs text-muted-foreground">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-1 rounded-md border border-border/70 px-2 py-1 text-xs hover:bg-muted"
      >
        Retry
      </button>
    </div>
  );
}
