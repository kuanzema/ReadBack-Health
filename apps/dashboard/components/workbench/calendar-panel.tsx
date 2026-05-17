import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Patient } from "@/lib/types";

interface CalendarPanelProps {
  patient: Patient;
}

interface Slot {
  id: string;
  day: string;
  time: string;
  recommended?: boolean;
}

const DEMO_SLOTS: Slot[] = [
  { id: "s1", day: "Tue", time: "9:20 AM", recommended: true },
  { id: "s2", day: "Tue", time: "11:40 AM" },
  { id: "s3", day: "Wed", time: "8:30 AM" },
  { id: "s4", day: "Thu", time: "10:00 AM" },
  { id: "s5", day: "Fri", time: "2:20 PM" },
];

export function CalendarPanel({ patient }: CalendarPanelProps) {
  const pcp = patient.careTeam.primaryCareProvider;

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
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Available slots</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {DEMO_SLOTS.map((slot) => (
              <button
                key={slot.id}
                className={
                  "flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent " +
                  (slot.recommended ? "border-primary/50 bg-primary/5" : "")
                }
              >
                <span>
                  {slot.day} {slot.time}
                </span>
                {slot.recommended && (
                  <Badge variant="default" className="text-[10px]">
                    AI pick
                  </Badge>
                )}
              </button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Recommendation</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p>Tue 9:20 AM with {pcp}</p>
            <ul className="ml-4 list-disc space-y-1">
              <li>Patient prefers morning visits</li>
              <li>Follow-ups use 20-minute slots</li>
              <li>Usual clinic location</li>
            </ul>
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
