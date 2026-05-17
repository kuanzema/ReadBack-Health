#!/usr/bin/env node
/**
 * Wipe crowd-intake patients (intake_source='crowd') between demo runs.
 * Preserves the 10 seeded patients (intake_source='seed').
 *
 * Usage:
 *   pnpm tsx scripts/reset-crowd-patients.ts
 *
 * Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment
 * (loaded from .env.local automatically by Next, but this script reads them
 * directly).
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";

function loadEnvLocal() {
  try {
    const raw = readFileSync(join(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch {
    // No .env.local — fall back to whatever's in the parent shell.
  }
}

async function main() {
  loadEnvLocal();

  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
    process.exit(1);
  }

  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // First: release any appointments crowd patients had booked, back to 'available'.
  const { data: crowd, error: listErr } = await sb
    .from("patients")
    .select("id")
    .eq("intake_source", "crowd");
  if (listErr) {
    console.error("list crowd failed:", listErr.message);
    process.exit(1);
  }

  const crowdIds = (crowd ?? []).map((r) => r.id as string);
  console.log(`Found ${crowdIds.length} crowd patient(s).`);

  if (crowdIds.length === 0) {
    console.log("Nothing to reset.");
    return;
  }

  const { error: releaseErr, count: released } = await sb
    .from("appointments")
    .update({ patient_id: null, status: "available", reason: null })
    .in("patient_id", crowdIds)
    .select("id", { count: "exact", head: true });
  if (releaseErr) console.warn("appointment release warning:", releaseErr.message);
  else console.log(`Released ${released ?? 0} appointment slot(s).`);

  const { error: delErr } = await sb
    .from("patients")
    .delete()
    .eq("intake_source", "crowd");
  if (delErr) {
    console.error("delete failed:", delErr.message);
    process.exit(1);
  }

  console.log(`Deleted ${crowdIds.length} crowd patient(s). Demo seed patients preserved.`);
}

main().catch((err) => {
  console.error("reset failed:", err);
  process.exit(1);
});
