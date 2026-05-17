import type { ReactNode } from "react";

import { InboxShell } from "@/components/inbox/inbox-shell";
import { LabelRail } from "@/components/inbox/label-rail";
import { ThreadList } from "@/components/inbox/thread-list";
import { getInboxId, isMissingEnvError } from "@/lib/agentmail";

interface InboxLayoutProps {
  children: ReactNode;
}

export default function InboxLayout({ children }: InboxLayoutProps) {
  const inboxAddress = safeGetInboxAddress();

  return (
    <main className="h-full overflow-hidden bg-background">
      <InboxShell
        labels={<LabelRail inboxAddress={inboxAddress} />}
        list={<ThreadList inboxAddress={inboxAddress} />}
        view={children}
      />
    </main>
  );
}

function safeGetInboxAddress(): string {
  try {
    return getInboxId();
  } catch (err) {
    if (isMissingEnvError(err)) return "not configured";
    throw err;
  }
}
