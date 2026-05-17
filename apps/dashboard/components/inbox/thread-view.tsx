import { ScrollArea } from "@/components/ui/scroll-area";
import type { InboxThread } from "@/lib/agentmail";

import { MessageBubble } from "./message-bubble";
import { ReplyComposer } from "./reply-composer";

interface Props {
  thread: InboxThread;
}

export function ThreadView({ thread }: Props) {
  return (
    <section className="flex h-full min-w-0 flex-col bg-background">
      <header className="shrink-0 border-b border-border/70 px-6 py-4">
        <h1 className="text-base font-semibold leading-snug tracking-tight">
          {thread.subject || "(no subject)"}
        </h1>
        <p className="mt-1 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {thread.messages.length} message{thread.messages.length === 1 ? "" : "s"}
        </p>
      </header>
      <ScrollArea className="flex-1">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-6 py-6">
          {thread.messages.map((message) => (
            <MessageBubble
              key={message.messageId}
              message={message}
              inboxAddress={thread.inboxAddress}
            />
          ))}
        </div>
      </ScrollArea>
      <ReplyComposer
        threadId={thread.threadId}
        lastMessageId={thread.lastMessageId}
      />
    </section>
  );
}
