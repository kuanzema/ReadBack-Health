import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { QueueStatusBadge } from "@/components/workbench/queue-status-badge";
import type { CallTask } from "@/lib/types";

interface PatientQueueProps {
  tasks: CallTask[];
  selectedId?: string;
}

const priorityVariant: Record<CallTask["priority"], "default" | "secondary" | "destructive" | "outline"> = {
  urgent: "destructive",
  high: "destructive",
  normal: "secondary",
  low: "outline",
};

export function PatientQueue({ tasks, selectedId }: PatientQueueProps) {
  return (
    <aside className="flex h-full w-full min-w-0 flex-col border-r border-border/70 bg-sidebar">
      <header className="flex items-baseline justify-between border-b border-border/70 px-4 py-3">
        <div className="flex flex-col">
          <h2 className="text-[13px] font-semibold tracking-tight text-foreground">
            Today&rsquo;s Calls
          </h2>
          <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Outreach queue
          </p>
        </div>
        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          {tasks.length}
        </span>
      </header>
      <ScrollArea className="flex-1">
        <ul className="space-y-0.5 p-2">
          {tasks.map((task) => {
            const active = task.patientId === selectedId;
            return (
              <li key={task.id}>
                <Link
                  href={`/?patient=${task.patientId}`}
                  className={
                    "group relative block rounded-lg px-3 py-2.5 transition-colors " +
                    (active
                      ? "bg-accent text-accent-foreground"
                      : "hover:bg-muted/60")
                  }
                >
                  {active && (
                    <span
                      aria-hidden
                      className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-[var(--brand)]"
                    />
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{task.patientName}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <QueueStatusBadge patientId={task.patientId} />
                      {task.priority !== "normal" && (
                        <Badge variant={priorityVariant[task.priority]} className="text-[10px]">
                          {task.priority}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{task.taskType}</p>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground/80">{task.hint}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      </ScrollArea>
    </aside>
  );
}
