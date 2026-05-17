import { Suspense } from "react";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { CalendarPanel } from "@/components/workbench/calendar-panel";
import { CallControls } from "@/components/workbench/call-controls";
import { LiveContext } from "@/components/workbench/live-context";
import { MemoryCard } from "@/components/workbench/memory-card";
import { MemoryCardSkeleton } from "@/components/workbench/memory-card-skeleton";
import { PatientProfile } from "@/components/workbench/patient-profile";
import { PatientQueue } from "@/components/workbench/patient-queue";
import { TranscriptPanel } from "@/components/workbench/transcript-panel";
import { CallSessionProvider } from "@/lib/call-session";
import { getAllPatients, getCallQueue, getPatient } from "@/lib/patients";

interface PageProps {
  searchParams: Promise<{ patient?: string }>;
}

export default async function Workbench({ searchParams }: PageProps) {
  const queue = getCallQueue();
  const { patient: requested } = await searchParams;
  const selectedId = requested ?? queue[0]?.patientId;
  const patient = selectedId ? getPatient(selectedId) : undefined;

  const task = queue.find((t) => t.patientId === selectedId);

  return (
    <CallSessionProvider>
      <main className="h-full overflow-hidden bg-background">
        <ResizablePanelGroup orientation="horizontal" className="h-full">
          <ResizablePanel id="queue" defaultSize="20%" minSize="12%" maxSize="40%">
            <PatientQueue tasks={queue} selectedId={selectedId} />
          </ResizablePanel>

          <ResizableHandle withHandle />

          <ResizablePanel id="main" defaultSize={patient ? "55%" : "80%"} minSize="30%">
            <section className="h-full overflow-y-auto">
              {patient ? (
                <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
                  <PatientProfile patient={patient} />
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
                <EmptyState patientCount={getAllPatients().length} />
              )}
            </section>
          </ResizablePanel>

          {patient && (
            <>
              <ResizableHandle withHandle />
              <ResizablePanel id="calendar" defaultSize="25%" minSize="15%" maxSize="40%">
                <CalendarPanel patient={patient} />
              </ResizablePanel>
            </>
          )}
        </ResizablePanelGroup>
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
