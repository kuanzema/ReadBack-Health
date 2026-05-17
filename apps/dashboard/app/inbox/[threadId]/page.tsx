import { notFound } from "next/navigation";

import { ThreadView } from "@/components/inbox/thread-view";
import {
  getThread,
  isAgentMailRequestError,
  isMissingEnvError,
} from "@/lib/agentmail";

interface PageProps {
  params: Promise<{ threadId: string }>;
}

export default async function ThreadPage({ params }: PageProps) {
  const { threadId } = await params;

  try {
    const thread = await getThread(threadId);
    return <ThreadView thread={thread} />;
  } catch (err) {
    if (isAgentMailRequestError(err) && err.status === 404) {
      notFound();
    }
    if (isMissingEnvError(err)) {
      return (
        <section className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
          <p className="text-sm font-medium">AgentMail isn't configured</p>
          <p className="text-xs text-muted-foreground">
            Set <code className="rounded bg-muted px-1 py-0.5 font-mono">{err.envVar}</code> in <code className="rounded bg-muted px-1 py-0.5 font-mono">.env</code> and restart the dev server.
          </p>
        </section>
      );
    }
    throw err;
  }
}
