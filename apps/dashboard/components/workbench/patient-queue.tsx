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
    <aside className="flex h-full w-80 shrink-0 flex-col border-r bg-card">
      <header className="flex items-baseline justify-between border-b px-4 py-3">
        <h2 className="text-sm font-semibold tracking-tight">Today&rsquo;s Calls</h2>
        <span className="text-xs text-muted-foreground">{tasks.length} patients</span>
      </header>
      <ScrollArea className="flex-1">
        <ul className="p-2">
          {tasks.map((task) => {
            const active = task.patientId === selectedId;
            return (
              <li key={task.id}>
                <Link
                  href={`/?patient=${task.patientId}`}
                  className={
                    "block rounded-md px-3 py-3 transition-colors hover:bg-accent " +
                    (active ? "bg-accent" : "")
                  }
                >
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
