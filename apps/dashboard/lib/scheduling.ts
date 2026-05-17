import "server-only";

import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface CalendarSlot {
  id: string;
  time: string;
  recommended: boolean;
}

interface CalendarFile {
  _meta: {
    description: string;
    timezone: string;
    asOfDate: string;
    slotDurationMinutes: number;
  };
  slots: Record<string, CalendarSlot[]>;
}

let cache: CalendarFile | null = null;

function load(): CalendarFile {
  if (cache) return cache;
  const path = join(process.cwd(), "..", "..", "data", "calendar.json");
  cache = JSON.parse(readFileSync(path, "utf8")) as CalendarFile;
  return cache;
}

export function getSlotsByDate(): Record<string, CalendarSlot[]> {
  return load().slots;
}
