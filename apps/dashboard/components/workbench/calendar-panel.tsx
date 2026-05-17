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
            <div className="scrollbar-thin max-h-52 space-y-3 overflow-y-auto pr-2">
              <div>
                <p className="font-medium text-foreground">Why this slot</p>
                <p className="mt-1">Earliest morning slot with {pcp}.</p>
              </div>
              <div>
                <p className="font-medium text-foreground">Patient preferences</p>
                <ul className="ml-4 mt-1 list-disc space-y-1">
                  <li>Prefers morning visits before 11 AM</li>
                  <li>20-minute slots (provider standard)</li>
                  <li>Usual clinic location, no transport help needed</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground">Coverage</p>
                <ul className="ml-4 mt-1 list-disc space-y-1">
                  <li>Insurance authorization current through Q3</li>
                  <li>Copay collected at check-in, last visit covered</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground">Cautions</p>
                <ul className="ml-4 mt-1 list-disc space-y-1">
                  <li>Avoid back-to-back with imaging if possible</li>
                  <li>Confirm interpreter not needed before booking</li>
                  <li>Flag any new medication changes for nurse review</li>
                </ul>
              </div>
              <div>
                <p className="font-medium text-foreground">Recent activity</p>
                <ul className="ml-4 mt-1 list-disc space-y-1">
                  <li>Last visit uneventful; routine cadence applies</li>
                  <li>Two no-shows in past 12 months — send SMS reminder day-of</li>
                </ul>
              </div>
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
