import type { InboxMessage } from "@/lib/agentmail";
import {
  displayName,
  formatMessageTimestamp,
  initialsFromAddress,
  shortAddress,
} from "@/lib/inbox-format";
import { cn } from "@/lib/utils";

interface Props {
  message: InboxMessage;
  inboxAddress: string;
}

export function MessageBubble({ message, inboxAddress }: Props) {
  const isOutgoing = message.isOutgoing;
  const body = message.extractedText || message.text || "(no body)";
  const initials = initialsFromAddress(message.from);
  const senderName = displayName(message.from);
  const senderEmail = shortAddress(message.from);
  const recipientLine = message.to
    .map((t) => displayName(t))
    .join(", ");

  return (
    <article
      className={cn(
        "flex flex-col rounded-xl border border-border/70 bg-card text-card-foreground shadow-sm",
        isOutgoing && "bg-accent/30",
      )}
    >
      <header className="flex items-start gap-3 px-4 pt-4">
        <span
          className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold uppercase",
            isOutgoing
              ? "bg-primary/10 text-primary"
              : "bg-muted text-muted-foreground",
          )}
        >
          {initials}
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="truncate text-sm font-semibold">{senderName}</span>
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatMessageTimestamp(message.timestamp)}
            </span>
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {senderEmail && senderEmail !== senderName ? senderEmail : null}
            {senderEmail && senderEmail !== senderName && recipientLine ? " · " : null}
            {recipientLine ? `to ${recipientLine}` : null}
          </p>
        </div>
      </header>
      <div className="px-4 pb-4 pt-3">
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-foreground">
          {body}
        </pre>
      </div>
      {/* explicit reference so future expansion can render contact context */}
      <span className="sr-only">{`Inbox ${inboxAddress}`}</span>
    </article>
  );
}
