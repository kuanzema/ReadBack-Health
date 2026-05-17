"use client";

import { useCallSession } from "@/lib/call-session";

interface QueueStatusBadgeProps {
  patientId: string;
}

/**
 * Status dot for a single row in the patient queue. Subscribes to the
 * CallSession context and animates only when this row's patient is the
 * active call target. Returns null otherwise so static rows stay clean.
 */
export function QueueStatusBadge({ patientId }: QueueStatusBadgeProps) {
  const { patientId: active, status } = useCallSession();
  if (active !== patientId || status === "idle") return null;

  switch (status) {
    case "calling":
      return (
        <span
          aria-label="dialing"
          className="inline-flex h-4 items-center gap-1 rounded-full bg-amber-500/15 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-amber-700"
        >
          <span className="inline-block h-1.5 w-1.5 animate-ping rounded-full bg-amber-500" />
          Dialing
        </span>
      );
    case "in_progress":
      return (
        <span
          aria-label="on call"
          className="inline-flex h-4 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-700"
        >
          <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
          On call
        </span>
      );
    case "ended":
      return (
        <span
          aria-label="wrap-up"
          className="inline-flex h-4 items-center gap-1 rounded-full bg-sky-500/15 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-sky-700"
        >
          Wrap-up
        </span>
      );
    case "complete":
      return (
        <span
          aria-label="complete"
          className="inline-flex h-4 items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-emerald-700"
        >
          ✓ Done
        </span>
      );
    case "failed":
      return (
        <span
          aria-label="failed"
          className="inline-flex h-4 items-center gap-1 rounded-full bg-red-500/15 px-1.5 text-[9px] font-semibold uppercase tracking-wider text-red-700"
        >
          Failed
        </span>
      );
    default:
      return null;
  }
}
