import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The three appointment slots Aria offers the caller. Same shape used by:
 *   - scripts/sync-agentphone.ts (substitutes pretty_label into the prompt
 *     at sync time, so AgentPhone's hosted LLM can speak the options)
 *   - apps/dashboard/app/api/voice/agentphone-webhook/route.ts (re-fetches
 *     the same set after a call ends, asks GPT which one the caller picked,
 *     then books that row)
 *
 * Deliberately NOT marked "server-only": this needs to import cleanly from
 * the standalone Node sync script. Callers supply their own SupabaseClient.
 */

export interface OfferedSlot {
  id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string;
  location_name: string;
  pretty_label: string;
}

export interface FetchOfferedSlotsOptions {
  count?: number;
  now?: Date;
  /** IANA TZ for `pretty_label`. Defaults to "America/Los_Angeles". */
  timeZone?: string;
}

/**
 * Pull the next N distinct day+hour available slots, spread across days so
 * the caller actually has a choice. Returns at most `count` (default 3).
 */
export async function fetchOfferedSlots(
  sb: SupabaseClient,
  opts: FetchOfferedSlotsOptions = {},
): Promise<OfferedSlot[]> {
  const count = opts.count ?? 3;
  const now = (opts.now ?? new Date()).toISOString();
  const tz = opts.timeZone ?? "America/Los_Angeles";

  // The seed pool has ~240 slots per day (10 providers × 8 hours × 3 slots/hour),
  // and we now dedupe by DAY so successive picks land on different dates.
  // 800 rows reliably spans 3+ distinct days, giving us headroom for a
  // first-choice + fallback pattern.
  const { data, error } = await sb
    .from("appointments")
    .select(
      "id, starts_at, ends_at, providers ( first_name, last_name, title ), locations ( name )",
    )
    .eq("status", "available")
    .gte("starts_at", now)
    .order("starts_at", { ascending: true })
    .limit(800);

  if (error) {
    throw new Error(`fetchOfferedSlots failed: ${error.message}`);
  }

  const picks: OfferedSlot[] = [];
  const seenBuckets = new Set<string>();
  for (const row of (data ?? []) as Record<string, unknown>[]) {
    const startsAt = row.starts_at as string;
    const d = new Date(startsAt);
    // Bucket by DAY only so successive offers land on different dates — when
    // the caller declines the first slot, Aria's next pitch should be a
    // different day, not the next 20-minute window on the same day.
    const bucket = dayLabel(d, tz);
    if (seenBuckets.has(bucket)) continue;
    seenBuckets.add(bucket);

    const prov = row.providers as
      | { first_name?: string; last_name?: string; title?: string }
      | null;
    const loc = row.locations as { name?: string } | null;
    const providerName = prov
      ? `Dr. ${(prov.first_name ?? "").trim()} ${(prov.last_name ?? "").trim()}`.trim()
      : "our care team";
    const locationName = loc?.name ?? "the Pasadena clinic";

    picks.push({
      id: row.id as string,
      starts_at: startsAt,
      ends_at: row.ends_at as string,
      provider_name: providerName,
      location_name: locationName,
      // Spoken label — kept short on purpose. Aria mentions the provider +
      // location ONCE in step 4's intro line, not on every slot. The
      // provider_name + location_name fields stay on the object so the
      // booking confirmation email can still say "with Dr. X at Y".
      pretty_label: `${dayLabel(d, tz)} at ${timeLabel(d, tz)}`,
    });

    if (picks.length >= count) break;
  }

  return picks;
}

function dayLabel(d: Date, tz: string): string {
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    timeZone: tz,
  });
}

function hourLabel(d: Date, tz: string): string {
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    hour12: true,
    timeZone: tz,
  });
}

function timeLabel(d: Date, tz: string): string {
  return d.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: tz,
  });
}
