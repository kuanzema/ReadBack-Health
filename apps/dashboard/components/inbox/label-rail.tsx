import { ArrowUpRight, Inbox, Send } from "lucide-react";
import Link from "next/link";

import { ComposeButton } from "@/components/inbox/compose-button";

import { LabelRailItem } from "./label-rail-item";

interface Props {
  inboxAddress: string;
}

export function LabelRail({ inboxAddress }: Props) {
  return (
    <aside className="flex h-full w-full min-w-0 flex-col border-r border-border/70 bg-sidebar">
      <div className="border-b border-border/70 px-3 py-3">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Mailbox
        </p>
        <p className="mt-1 truncate text-[13px] font-medium text-foreground" title={inboxAddress}>
          {inboxAddress}
        </p>
      </div>
      <div className="p-2">
        <ComposeButton />
      </div>
      <nav className="flex-1 space-y-0.5 px-2 pb-3">
        <LabelRailItem href="/inbox" folder="inbox" icon={<Inbox className="h-3.5 w-3.5" aria-hidden />} label="Inbox" />
        <LabelRailItem href="/inbox?folder=sent" folder="sent" icon={<Send className="h-3.5 w-3.5" aria-hidden />} label="Sent" />
      </nav>
      <div className="border-t border-border/70 px-3 py-3 text-[11px] text-muted-foreground">
        <Link
          href="https://app.agentmail.to/"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 hover:text-foreground"
        >
          Manage in AgentMail
          <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>
    </aside>
  );
}
