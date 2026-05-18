#!/usr/bin/env node
/**
 * Push the locally-versioned INBOUND_SCRIPT_PROMPT + BEGIN_MESSAGE into the
 * AgentPhone agent so a real phone call uses the prompt that's checked into
 * git. Run after every edit to apps/call-agent/src/system-prompt.ts —
 * AgentPhone does NOT auto-pull, and copy-pasting into the console is
 * easy to forget or do from a stale clipboard.
 *
 * Usage:
 *   pnpm tsx scripts/sync-agentphone.ts
 *
 * Required env (loaded from .env.local automatically):
 *   AGENTPHONE_API_KEY
 *   AGENTPHONE_AGENT_ID
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { BEGIN_MESSAGE, INBOUND_SCRIPT_PROMPT } from "../apps/call-agent/src/system-prompt";
import { fetchOfferedSlots, type OfferedSlot } from "../apps/dashboard/lib/voice/offered-slots";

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

  const apiKey = process.env.AGENTPHONE_API_KEY;
  const agentId = process.env.AGENTPHONE_AGENT_ID;
  if (!apiKey || !agentId) {
    console.error("Missing AGENTPHONE_API_KEY or AGENTPHONE_AGENT_ID in env / .env.local");
    process.exit(1);
  }

  // Fetch the three appointment slots Aria will offer this call. We bake
  // them into the prompt as static lines at sync time; the post-call webhook
  // re-fetches the same set to map the caller's verbal pick back to a row.
  const sbUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const sbKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!sbUrl || !sbKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in env / .env.local");
    process.exit(1);
  }
  const sb = createClient(sbUrl, sbKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let offeredSlots: OfferedSlot[] = [];
  try {
    offeredSlots = await fetchOfferedSlots(sb, { count: 2 });
  } catch (err) {
    console.error("fetchOfferedSlots failed:", err);
    process.exit(1);
  }
  if (offeredSlots.length === 0) {
    console.error("No available appointment slots found — refusing to sync a prompt with empty offers.");
    process.exit(1);
  }
  const slotLines = offeredSlots
    .map((s, i) => `   ${i + 1}. ${s.pretty_label}`)
    .join("\n");
  const renderedPrompt = INBOUND_SCRIPT_PROMPT.replace("{{SLOTS}}", slotLines);

  const url = `https://api.agentphone.ai/v1/agents/${agentId}`;
  // voiceMode: registering a webhook on a hosted agent flips voiceMode to
  // "webhook" silently — and in webhook mode AgentPhone stops generating
  // Aria's mid-call responses, so she sits mute after the begin message.
  // Re-pin to "hosted" on every sync.
  const body = {
    systemPrompt: renderedPrompt,
    beginMessage: BEGIN_MESSAGE,
    voiceMode: "hosted",
  };

  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`PATCH ${url} -> HTTP ${res.status}`);
    console.error(text);
    process.exit(1);
  }

  // Re-fetch and confirm what we set is what's there.
  const check = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  const live = (await check.json()) as {
    systemPrompt?: string;
    beginMessage?: string;
    voiceMode?: string;
  };

  const promptMatches = live.systemPrompt === renderedPrompt;
  const beginMatches = live.beginMessage === BEGIN_MESSAGE;
  const voiceModeOk = live.voiceMode === "hosted";

  console.log(`Agent ${agentId}`);
  console.log(`  voiceMode:     ${voiceModeOk ? "✓ hosted" : `✗ ${live.voiceMode}`}`);
  console.log(`  systemPrompt:  ${promptMatches ? "✓ synced" : "✗ mismatch"}  (${(live.systemPrompt ?? "").length} chars)`);
  console.log(`  beginMessage:  ${beginMatches ? "✓ synced" : "✗ mismatch"}  "${live.beginMessage ?? ""}"`);
  console.log(`  slots offered: ${offeredSlots.length}`);
  for (const [i, s] of offeredSlots.entries()) {
    console.log(`     ${i + 1}. ${s.pretty_label}`);
  }

  // Smoke check: confirm no leftover DOB ask in the live prompt body.
  // Walk line-by-line — a line mentioning DOB is fine if it's a prohibition
  // ("NEVER collect date of birth"), but flag any line that LOOKS like an
  // instruction to ask (no NEVER/NO/DON'T, and adjacent to a question word).
  const promptLines = (live.systemPrompt ?? "").split("\n");
  const dobAskLines: string[] = [];
  for (const line of promptLines) {
    if (!/date of birth|date_of_birth|\bdob\b|birthday/i.test(line)) continue;
    if (/never|\bno\b|\bnot\b|don'?t|do not|forbid/i.test(line)) continue;
    dobAskLines.push(line.trim());
  }
  if (dobAskLines.length) {
    console.warn(`  ⚠ live prompt has ${dobAskLines.length} line(s) that may still ask for DOB:`);
    for (const m of dobAskLines) console.warn(`     "${m}"`);
  }

  if (!promptMatches || !beginMatches) process.exit(2);
}

main().catch((err) => {
  console.error("sync failed:", err);
  process.exit(1);
});
