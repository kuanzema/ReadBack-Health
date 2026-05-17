"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatPhone, initials } from "@/lib/format";
import { useCallSession } from "@/lib/call-session";
import type { Patient } from "@/lib/types";

interface CallControlsProps {
  patient: Patient;
  taskId?: string;
}

const STATUS_LABEL: Record<string, string> = {
  idle: "Ready to call",
  calling: "Dialing",
  in_progress: "On call",
  ended: "Call ended",
  complete: "Complete",
  failed: "Call failed",
};

// Status dot color: maps each call state to a semantic color token.
// Keeping this here (vs the badge variant map) reads more deliberate than
// a chunky filled badge wedged between the avatar and the name.
const STATUS_DOT: Record<string, string> = {
  idle: "bg-muted-foreground/50",
  calling: "bg-amber-500",
  in_progress: "bg-[var(--brand)]",
  ended: "bg-muted-foreground/70",
  complete: "bg-emerald-500",
  failed: "bg-destructive",
};

const STATUS_PULSE: Record<string, boolean> = {
  calling: true,
  in_progress: true,
};

export function CallControls({ patient, taskId }: CallControlsProps) {
  const session = useCallSession();
  const router = useRouter();
  const isThisPatient = session.patientId === patient.id;
  const status = isThisPatient ? session.status : "idle";
  const saveStatus = isThisPatient ? session.saveStatus : { kind: "idle" as const };

  const duration = useLiveDuration(
    isThisPatient && status === "in_progress" ? session.startedAt : null,
  );

  const fullName = `${patient.demographics.firstName} ${patient.demographics.lastName}`;

  const handleSave = () => {
    // Supermemory takes a couple seconds to index a new document, so wait
    // before triggering the MemoryCard server-component re-fetch.
    void session.saveCallMemory(() => {
      window.setTimeout(() => router.refresh(), 3500);
    });
  };

  return (
    <Card size="sm" className="px-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {/* Identity block: avatar + name + phone/language. Left-aligned so the
            name reads as the primary heading without a badge interrupting it. */}
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <Avatar>
            <AvatarImage src={`/api/patient-avatar/${patient.id}`} alt="" />
            <AvatarFallback className="bg-[var(--brand-soft)] text-[11px] font-medium text-[var(--brand-deep)] dark:bg-[var(--brand)]/15 dark:text-[var(--brand)]">
              {initials(patient.demographics.firstName, patient.demographics.lastName)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium text-foreground">
              {labelFor(status, fullName)}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {saveSubtitle(saveStatus) ??
                subtitleFor(status, patient, duration, session.simulated, session.error)}
            </p>
          </div>
        </div>

        {/* Status indicator + actions, right-aligned and wrapping together
            so the multi-button "ended" state stays composed at narrow widths. */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
          <StatusIndicator status={status} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {status === "idle" && (
              <Button onClick={() => session.startCall(patient.id, taskId)}>Call patient</Button>
            )}
            {status === "calling" && (
              <Button disabled variant="secondary">
                Dialing…
              </Button>
            )}
            {status === "in_progress" && (
              <Button onClick={session.endCall} variant="destructive">
                End call
              </Button>
            )}
            {status === "ended" && (
              <>
                <Button variant="outline" onClick={() => session.startCall(patient.id, taskId)}>
                  Call again
                </Button>
                {saveStatus.kind === "saved" ? (
                  <Button variant="outline" disabled>
                    ✓ Saved to memory
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={handleSave}
                    disabled={saveStatus.kind === "saving"}
                  >
                    {saveStatus.kind === "saving" ? "Saving…" : "Save to memory"}
                  </Button>
                )}
                <Button onClick={session.markComplete}>Mark complete</Button>
              </>
            )}
            {status === "complete" && (
              <Button variant="outline" onClick={session.reset}>
                New call
              </Button>
            )}
            {status === "failed" && (
              <Button onClick={() => session.startCall(patient.id, taskId)} variant="outline">
                Retry
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function StatusIndicator({ status }: { status: string }) {
  const dot = STATUS_DOT[status] ?? "bg-muted-foreground/50";
  const pulses = STATUS_PULSE[status];
  return (
    <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
      <span className="relative inline-flex size-1.5">
        {pulses && (
          <span
            aria-hidden
            className={`absolute inset-0 inline-flex animate-ping rounded-full opacity-60 ${dot}`}
          />
        )}
        <span aria-hidden className={`relative inline-flex size-1.5 rounded-full ${dot}`} />
      </span>
      {STATUS_LABEL[status]}
    </span>
  );
}

function saveSubtitle(s: ReturnType<typeof useCallSession>["saveStatus"]): string | null {
  switch (s.kind) {
    case "saving":
      return "Writing summary to Supermemory…";
    case "saved":
      return `Saved: ${s.summary.slice(0, 120)}${s.summary.length > 120 ? "…" : ""}`;
    case "error":
      return `Save failed: ${s.message}`;
    default:
      return null;
  }
}

function labelFor(status: string, name: string): string {
  switch (status) {
    case "idle":
      return name;
    case "calling":
      return `Calling ${name}`;
    case "in_progress":
      return `On call with ${name}`;
    case "ended":
      return `${name} — call ended`;
    case "complete":
      return `${name} — task complete`;
    case "failed":
      return `Failed to reach ${name}`;
    default:
      return name;
  }
}

function subtitleFor(
  status: string,
  patient: Patient,
  duration: string,
  simulated: boolean,
  error: string | null,
): string {
  const base = `${formatPhone(patient.contact.phone)} · ${patient.demographics.preferredLanguage}`;
  if (error) return error;
  if (status === "in_progress") {
    return `${duration} · ${simulated ? "simulated" : "live"}`;
  }
  if (status === "calling") {
    return `connecting via AgentPhone${simulated ? " (simulated)" : ""}`;
  }
  return base;
}

function useLiveDuration(startedAt: number | null): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [startedAt]);
  if (!startedAt) return "0:00";
  const elapsed = Math.max(0, Math.floor((now - startedAt) / 1000));
  const m = Math.floor(elapsed / 60);
  const s = elapsed % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}
