import { Suspense, type ReactNode } from "react";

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
        labels={
          <Suspense fallback={<InboxPanelFallback />}>
            <LabelRail inboxAddress={inboxAddress} />
          </Suspense>
        }
        list={
          <Suspense fallback={<InboxPanelFallback />}>
            <ThreadList inboxAddress={inboxAddress} />
          </Suspense>
        }
        view={children}
      />
    </main>
  );
}

function InboxPanelFallback() {
  return <div className="h-full w-full bg-sidebar" />;
}

function safeGetInboxAddress(): string {
  try {
    return getInboxId();
  } catch (err) {
    if (isMissingEnvError(err)) return "not configured";
    throw err;
  }
}
