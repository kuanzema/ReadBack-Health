import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SchedulingCalendar } from "@/components/workbench/scheduling-calendar";
import { getSlotsByDate } from "@/lib/scheduling";
import type { Patient } from "@/lib/types";

interface CalendarPanelProps {
  patient: Patient;
}

export function CalendarPanel({ patient }: CalendarPanelProps) {
  const pcp = patient.careTeam.primaryCareProvider;
  const slotsByDate = getSlotsByDate();

  return (
    <aside className="flex h-full w-full min-w-0 flex-col border-l border-border/70 bg-sidebar">
      <header className="border-b border-border/70 px-4 py-3">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          Scheduling
        </p>
        <h2 className="mt-0.5 text-[13px] font-semibold tracking-tight text-foreground">
          {pcp}
        </h2>
      </header>
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
        <SchedulingCalendar slotsByDate={slotsByDate} />
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Recommendation</CardTitle>
          </CardHeader>
          <CardContent className="text-xs text-muted-foreground">
            <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
              <p>Earliest morning slot with {pcp}</p>
              <ul className="ml-4 list-disc space-y-1">
                <li>Patient prefers morning visits</li>
                <li>Follow-ups use 20-minute slots</li>
                <li>Usual clinic location</li>
                <li>Last visit was uneventful; routine cadence applies</li>
                <li>Avoid back-to-back with imaging if possible</li>
                <li>Check insurance authorization before booking</li>
              </ul>
            </div>
          </CardContent>
        </Card>
        <div className="mt-auto flex flex-col gap-2">
          <Button className="w-full">Book appointment</Button>
          <Button variant="outline" className="w-full">
            Send follow-up
          </Button>
        </div>
      </div>
    </aside>
  );
}
