"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { PatientQueue } from "@/components/workbench/patient-queue";
import { getOptionalBrowserSupabase } from "@/lib/supabase/browser";
import type { CallTask } from "@/lib/types";

interface PatientQueueLiveProps {
  initialTasks: CallTask[];
  selectedId?: string;
}

interface PatientInsertPayload {
  id: string;
  first_name: string;
  last_name: string;
  intake_source: "seed" | "crowd";
  intake_reason: string | null;
  preferred_language: string | null;
}

const NEW_BADGE_MS = 30_000;

function rowToTask(row: PatientInsertPayload): CallTask {
  return {
    id: `task-${row.id}`,
    patientId: row.id,
    patientName: `${row.first_name} ${row.last_name}`,
    taskType: "New patient intake",
    priority: "normal",
    status: "not_started",
    hint: row.intake_reason ?? "Just intaked — schedule first visit",
    preferredLanguage: row.preferred_language ?? "English",
  };
}

/**
 * Live wrapper around <PatientQueue>. Subscribes to Supabase Realtime on
 * `patients` and prepends new crowd intakes as they arrive, animated with a
 * green "New" badge for ~30s. Also calls router.refresh() so server-rendered
 * patient detail pages pick up the new row when the user clicks in.
 */
export function PatientQueueLive({ initialTasks, selectedId }: PatientQueueLiveProps) {
  const [tasks, setTasks] = useState<CallTask[]>(initialTasks);
  const [newIds, setNewIds] = useState<Set<string>>(() => new Set());
  const router = useRouter();
  const timeoutsRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Re-sync when the server-rendered list changes (e.g. after router.refresh()).
  useEffect(() => {
    setTasks((prev) => {
      const incomingIds = new Set(initialTasks.map((t) => t.patientId));
      // Keep any optimistically-added rows that aren't yet in the server snapshot.
      const optimistic = prev.filter((t) => !incomingIds.has(t.patientId));
      return [...optimistic, ...initialTasks];
    });
  }, [initialTasks]);

  useEffect(() => {
    const supabase = getOptionalBrowserSupabase();
    if (!supabase) {
      return;
    }

    const channel = supabase
      .channel("patient-queue-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "patients" },
        (payload) => {
          const row = payload.new as PatientInsertPayload;
          if (row.intake_source !== "crowd") return;

          setTasks((prev) => {
            if (prev.some((t) => t.patientId === row.id)) return prev;
            return [rowToTask(row), ...prev];
          });

          setNewIds((prev) => {
            const next = new Set(prev);
            next.add(row.id);
            return next;
          });

          // Schedule "New" badge cleanup.
          const existing = timeoutsRef.current.get(row.id);
          if (existing) clearTimeout(existing);
          const handle = setTimeout(() => {
            setNewIds((prev) => {
              if (!prev.has(row.id)) return prev;
              const next = new Set(prev);
              next.delete(row.id);
              return next;
            });
            timeoutsRef.current.delete(row.id);
          }, NEW_BADGE_MS);
          timeoutsRef.current.set(row.id, handle);

          // Refresh server components so /api/patients-derived data (chart,
          // memory card, etc.) is available when the user clicks the row.
          router.refresh();
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "patients" },
        (payload) => {
          // REPLICA IDENTITY FULL gives us the old row; we only need the id.
          const oldRow = payload.old as { id?: string } | null;
          const deletedId = oldRow?.id;
          if (!deletedId) return;

          setTasks((prev) => prev.filter((t) => t.patientId !== deletedId));
          setNewIds((prev) => {
            if (!prev.has(deletedId)) return prev;
            const next = new Set(prev);
            next.delete(deletedId);
            return next;
          });
          const pending = timeoutsRef.current.get(deletedId);
          if (pending) {
            clearTimeout(pending);
            timeoutsRef.current.delete(deletedId);
          }
          router.refresh();
        },
      )
      .subscribe();

    return () => {
      // Capture the current map so the cleanup is stable.
      const handles = timeoutsRef.current;
      handles.forEach((h) => clearTimeout(h));
      handles.clear();
      supabase.removeChannel(channel);
    };
  }, [router]);

  const newPatientIds = useMemo<ReadonlySet<string>>(() => newIds, [newIds]);

  return <PatientQueue tasks={tasks} selectedId={selectedId} newPatientIds={newPatientIds} />;
}
