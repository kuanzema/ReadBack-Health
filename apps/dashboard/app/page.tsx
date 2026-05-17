import { Suspense } from "react";

import { CalendarPanel } from "@/components/workbench/calendar-panel";
import { CallControls } from "@/components/workbench/call-controls";
import { CopayStatusCard } from "@/components/workbench/copay-status-card";
import { LiveContext } from "@/components/workbench/live-context";
import { MemoryCard } from "@/components/workbench/memory-card";
import { MemoryCardSkeleton } from "@/components/workbench/memory-card-skeleton";
import { PatientProfile } from "@/components/workbench/patient-profile";
import { PatientQueueLive } from "@/components/workbench/patient-queue-live";
import { TranscriptPanel } from "@/components/workbench/transcript-panel";
import { WorkbenchShell } from "@/components/workbench/workbench-shell";
import { CallSessionProvider } from "@/lib/call-session";
import { getAllPatients, getCallQueue, getPatient } from "@/lib/patients";

interface PageProps {
  searchParams: Promise<{ patient?: string }>;
}

export default async function Workbench({ searchParams }: PageProps) {
  const queue = await getCallQueue();
  const { patient: requested } = await searchParams;
  const selectedId = requested ?? queue[0]?.patientId;
  const patient = selectedId ? await getPatient(selectedId) : undefined;

  const task = queue.find((t) => t.patientId === selectedId);
  const totalPatientCount = patient ? 0 : (await getAllPatients()).length;

  return (
    <CallSessionProvider>
      <main className="h-full overflow-hidden bg-background">
        <WorkbenchShell
          queue={<PatientQueueLive initialTasks={queue} selectedId={selectedId} />}
          main={
            <section className="h-full overflow-y-auto">
              {patient ? (
                <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
                  <PatientProfile patient={patient} />
                  <CopayStatusCard patientId={patient.id} />
                  <CallControls patient={patient} taskId={task?.id} />
                  {/* key by patient.id so LiveContext fully remounts on switch —
                      avoids stale search hits leaking across patients */}
                  <LiveContext key={patient.id} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <Suspense fallback={<MemoryCardSkeleton />} key={patient.id}>
                      <MemoryCard patient={patient} />
                    </Suspense>
                    <TranscriptPanel patient={patient} />
                  </div>
                </div>
              ) : (
                <EmptyState patientCount={totalPatientCount} />
              )}
            </section>
          }
          calendar={patient ? <CalendarPanel patient={patient} /> : null}
        />
      </main>
    </CallSessionProvider>
  );
}

function EmptyState({ patientCount }: { patientCount: number }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
      <h1 className="text-xl font-semibold">CareOps Patient Call Workbench</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Select a patient from the queue to load their profile, memory, and scheduling options.
      </p>
      <p className="mt-4 text-xs text-muted-foreground">{patientCount} demo patients loaded</p>
    </div>
  );
}
