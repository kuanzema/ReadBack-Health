"use client";

import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { CalendarSlot } from "@/lib/scheduling";

interface Props {
  slotsByDate: Record<string, CalendarSlot[]>;
}

const WEEKDAY_SHORT: Record<number, string> = {
  0: "Sun",
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
};

const MONTH_SHORT: Record<number, string> = {
  0: "Jan",
  1: "Feb",
  2: "Mar",
  3: "Apr",
  4: "May",
  5: "Jun",
  6: "Jul",
  7: "Aug",
  8: "Sep",
  9: "Oct",
  10: "Nov",
  11: "Dec",
};

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatShortDate(d: Date): string {
  return `${WEEKDAY_SHORT[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
}

function isWeekend(d: Date): boolean {
  const dow = d.getDay();
  return dow === 0 || dow === 6;
}

export function SchedulingCalendar({ slotsByDate }: Props) {
  const [selected, setSelected] = useState<Date | undefined>(new Date());

  const { slots, label, emptyMessage } = useMemo(() => {
    if (!selected) {
      return { slots: [] as CalendarSlot[], label: "Pick a date", emptyMessage: "" };
    }
    const label = formatShortDate(selected);
    if (isWeekend(selected)) {
      return { slots: [] as CalendarSlot[], label, emptyMessage: "Clinic closed on weekends." };
    }
    const slots = slotsByDate[dateKey(selected)] ?? [];
    return {
      slots,
      label,
      emptyMessage: slots.length === 0 ? "No openings this day." : "",
    };
  }, [selected, slotsByDate]);

  return (
    <>
      <Card>
        <CardContent className="px-2 py-3">
          <Calendar mode="single" selected={selected} onSelect={setSelected} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-baseline justify-between gap-2">
            <CardTitle className="text-sm">Available slots</CardTitle>
            <div className="flex items-center gap-1.5">
              {slots.length > 0 && (
                <Badge variant="outline" className="text-[10px]">
                  {slots.length}
                </Badge>
              )}
              <span className="text-[11px] text-muted-foreground">{label}</span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          {emptyMessage ? (
            <p className="text-xs text-muted-foreground">{emptyMessage}</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {slots.map((slot) => (
                <button
                  key={slot.id}
                  className={
                    "flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition-colors hover:bg-accent " +
                    (slot.recommended ? "border-primary/50 bg-primary/5" : "")
                  }
                >
                  <span>{slot.time}</span>
                  {slot.recommended && (
                    <Badge variant="default" className="text-[10px]">
                      AI pick
                    </Badge>
                  )}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
