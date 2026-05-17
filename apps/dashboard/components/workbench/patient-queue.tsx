import Link from "next/link";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { QueueStatusBadge } from "@/components/workbench/queue-status-badge";
import type { CallTask } from "@/lib/types";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

interface PatientQueueProps {
  tasks: CallTask[];
  selectedId?: string;
  /** IDs of patients that were intaked within the last ~30s — render with a "New" badge + fade-in. */
  newPatientIds?: ReadonlySet<string>;
}

const priorityVariant: Record<CallTask["priority"], "default" | "secondary" | "destructive" | "outline"> = {
  urgent: "destructive",
  high: "destructive",
  normal: "secondary",
  low: "outline",
};

export function PatientQueue({ tasks, selectedId, newPatientIds }: PatientQueueProps) {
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
            const isNew = newPatientIds?.has(task.patientId) ?? false;
            return (
              <li
                key={task.id}
                data-new={isNew || undefined}
                className={isNew ? "animate-in fade-in slide-in-from-top-1 duration-500" : undefined}
              >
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
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar size="sm">
                        <AvatarImage src={`/api/patient-avatar/${task.patientId}`} alt="" />
                        <AvatarFallback>{initials(task.patientName)}</AvatarFallback>
                      </Avatar>
                      <span className="truncate text-sm font-medium">{task.patientName}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isNew && (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/20 text-[10px] font-semibold uppercase tracking-wider">
                          New
                        </Badge>
                      )}
                      <QueueStatusBadge patientId={task.patientId} />
                      {task.priority !== "normal" && (
                        <Badge variant={priorityVariant[task.priority]} className="text-[10px]">
                          {task.priority}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <p className="mt-0.5 truncate pl-8 text-xs text-muted-foreground">{task.taskType}</p>
                  <p className="mt-0.5 truncate pl-8 text-xs text-muted-foreground/80">{task.hint}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      </ScrollArea>
    </aside>
  );
}
