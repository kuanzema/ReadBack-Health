"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";

interface DeleteIntakeButtonProps {
  patientId: string;
  patientName: string;
}

/**
 * Small destructive button that wipes a crowd-intake patient from Supabase
 * via DELETE /api/patients/[id]. Only renders for patients with
 * intakeSource === "crowd" (the parent component decides whether to mount us).
 */
export function DeleteIntakeButton({ patientId, patientName }: DeleteIntakeButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleClick() {
    setError(null);
    if (!window.confirm(`Delete crowd intake "${patientName}"? Their appointment slots return to available.`)) {
      return;
    }
    startTransition(async () => {
      try {
        const res = await fetch(`/api/patients/${encodeURIComponent(patientId)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(body.message ?? `HTTP ${res.status}`);
        }
        // Navigate home; Realtime DELETE event will remove the row from the queue too.
        router.push("/");
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Delete failed");
      }
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleClick}
        disabled={isPending}
        className="h-7 gap-1.5 border-destructive/30 px-2 text-[11px] font-medium text-destructive hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="h-3 w-3" />
        {isPending ? "Deleting…" : "Delete intake"}
      </Button>
      {error && <p className="text-[10px] text-destructive">{error}</p>}
    </div>
  );
}
