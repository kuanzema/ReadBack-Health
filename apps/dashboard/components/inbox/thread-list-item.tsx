"use client";

import Link from "next/link";
import { useSearchParams, useSelectedLayoutSegment } from "next/navigation";

import type { InboxThreadSummary } from "@/lib/agentmail";
import {
  formatThreadTimestamp,
  summarizeParticipants,
} from "@/lib/inbox-format";
import { cn } from "@/lib/utils";

interface Props {
  thread: InboxThreadSummary;
  inboxAddress: string;
}

export function ThreadListItem({ thread, inboxAddress }: Props) {
  const segment = useSelectedLayoutSegment();
  const params = useSearchParams();
  const folder = params.get("folder");
  const active = segment === thread.threadId;
  const participants = summarizeParticipants(
    thread.isOutgoing ? thread.recipients : thread.senders,
    inboxAddress,
  );
  const href = folder
    ? `/inbox/${thread.threadId}?folder=${encodeURIComponent(folder)}`
    : `/inbox/${thread.threadId}`;

  return (
    <Link
      href={href}
      className={cn(
        "group relative block rounded-lg px-3 py-2.5 transition-colors",
        active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-[var(--brand)]"
        />
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          {thread.isOutgoing && (
            <span className="shrink-0 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              To
            </span>
          )}
          <span className="truncate text-sm font-medium">{participants}</span>
        </span>
        <span className="shrink-0 text-[11px] text-muted-foreground">
          {formatThreadTimestamp(thread.timestamp)}
        </span>
      </div>
      <p className="mt-0.5 truncate text-xs font-medium text-foreground/80">
        {thread.subject || "(no subject)"}
      </p>
      {thread.preview && (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          {thread.preview}
        </p>
      )}
      {thread.messageCount > 1 && (
        <span className="absolute right-3 bottom-2 rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          {thread.messageCount}
        </span>
      )}
    </Link>
  );
}
