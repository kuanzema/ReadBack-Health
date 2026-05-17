"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useCallSession } from "@/lib/call-session";
import type { Patient } from "@/lib/types";

interface CallControlsProps {
  patient: Patient;
  taskId?: string;
}

const STATUS_LABEL: Record<string, string> = {
  idle: "Ready to call",
  calling: "Dialing…",
  in_progress: "On call",
  ended: "Call ended",
  complete: "Complete",
  failed: "Call failed",
};

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  idle: "outline",
  calling: "secondary",
  in_progress: "default",
  ended: "secondary",
  complete: "outline",
  failed: "destructive",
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
    <Card className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="flex items-center gap-3">
        <Badge variant={STATUS_VARIANT[status]} className="text-[10px] uppercase tracking-wide">
          {STATUS_LABEL[status]}
        </Badge>
        <div className="text-sm">
          <p className="font-medium">{labelFor(status, fullName)}</p>
          <p className="text-xs text-muted-foreground">
            {saveSubtitle(saveStatus) ??
              subtitleFor(status, patient, duration, session.simulated, session.error)}
          </p>
        </div>
      </div>
      <div className="flex gap-2">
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
    </Card>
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
  const base = `${patient.contact.phone} · ${patient.demographics.preferredLanguage}`;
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
