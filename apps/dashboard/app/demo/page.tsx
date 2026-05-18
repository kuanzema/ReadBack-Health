import {
  BEGIN_MESSAGE,
  INBOUND_SCRIPT_PROMPT,
  TOOL_ROUTE_PATHS,
  TOOL_SCHEMAS,
} from "@readback/call-agent";

import { listCrowdPatients } from "@/lib/patient-store";
import { getServerSupabase } from "@/lib/supabase/server";
import { fetchOfferedSlots, type OfferedSlot } from "@/lib/voice/offered-slots";
import { DemoLine } from "./demo-line";

export const metadata = {
  title: "Demo line · Ridgeline Health",
};

export const revalidate = 0;
export const dynamic = "force-dynamic";

export default async function DemoPage() {
  const raw = process.env.AGENTPHONE_FROM_NUMBER ?? "";
  const e164 = normalizeE164(raw);
  const agentId = process.env.AGENTPHONE_AGENT_ID ?? "";
  const transferTo = process.env.AGENTPHONE_TRANSFER_TO_NUMBER ?? "";
  const hasToolToken = (process.env.READBACK_TOOL_TOKEN ?? "").length > 0;
  const publicAppUrl =
    process.env.AGENTPHONE_TOOL_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_BASE_URL ??
    "http://localhost:3000";

  // The four tool routes Aria calls. Names match TOOL_SCHEMAS entries.
  const tools = TOOL_SCHEMAS.map((schema) => ({
    name: schema.name,
    description: schema.description,
    path: TOOL_ROUTE_PATHS[schema.name] ?? "",
    fullUrl: TOOL_ROUTE_PATHS[schema.name]
      ? `${publicAppUrl}${TOOL_ROUTE_PATHS[schema.name]}`
      : "",
  }));

  let initialIntakes: {
    id: string;
    name: string;
    intake_at: string;
    reason: string;
    email?: string | null;
  }[] = [];
  let supabaseOk = true;
  let supabaseError: string | null = null;
  let offeredSlots: OfferedSlot[] = [];
  try {
    const sb = getServerSupabase();
    const rows = await listCrowdPatients();
    initialIntakes = rows.map((r) => ({
      id: r.id,
      name: `${r.first_name} ${r.last_name}`,
      intake_at: r.intake_at ?? r.created_at ?? new Date().toISOString(),
      reason: r.intake_reason ?? "New patient intake",
      email: r.email,
    }));
    offeredSlots = await fetchOfferedSlots(sb, { count: 2 });
  } catch (err) {
    supabaseOk = false;
    supabaseError = err instanceof Error ? err.message : String(err);
  }

  const slotLines = offeredSlots.length
    ? offeredSlots.map((s, i) => `   ${i + 1}. ${s.pretty_label}`).join("\n")
    : "   (no slots available — sync will fail until appointments are seeded)";
  const renderedPrompt = INBOUND_SCRIPT_PROMPT.replace("{{SLOTS}}", slotLines);

  const setupGaps: { key: string; label: string; hint: string }[] = [];
  if (!agentId)
    setupGaps.push({
      key: "AGENTPHONE_AGENT_ID",
      label: "Agent id not set",
      hint: "Set AGENTPHONE_AGENT_ID in .env.local; without it the AgentPhone agent can't be addressed.",
    });
  if (!e164)
    setupGaps.push({
      key: "AGENTPHONE_FROM_NUMBER",
      label: "Phone number not set",
      hint: "Set AGENTPHONE_FROM_NUMBER in .env.local.",
    });
  if (!transferTo)
    setupGaps.push({
      key: "AGENTPHONE_TRANSFER_TO_NUMBER",
      label: "Human transfer destination not set",
      hint: "Set AGENTPHONE_TRANSFER_TO_NUMBER in .env.local — needed for the warm-transfer step.",
    });
  if (!hasToolToken)
    setupGaps.push({
      key: "READBACK_TOOL_TOKEN",
      label: "Shared tool secret not set",
      hint: "Set READBACK_TOOL_TOKEN in .env.local AND in the AgentPhone tool headers as x-readback-tool-token.",
    });

  return (
    <main className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6 py-10">
      <header className="mb-8">
        <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Ridgeline Health · CareOps demo
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          Call the demo line
        </h1>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">
          Anyone in the audience can dial in. Aria, the AI agent, will register
          you as a new patient and book an appointment. Your name fades in on the
          workbench in real time.
        </p>
      </header>

      <DemoLine
        e164={e164}
        displayNumber={formatUS(e164)}
        agentId={agentId}
        transferTo={transferTo}
        hasToolToken={hasToolToken}
        publicAppUrl={publicAppUrl}
        setupGaps={setupGaps}
        beginMessage={BEGIN_MESSAGE}
        promptText={renderedPrompt}
        tools={tools}
        initialIntakes={initialIntakes}
        supabaseOk={supabaseOk}
        supabaseError={supabaseError}
      />
      </div>
    </main>
  );
}

function normalizeE164(raw: string): string {
  const digits = raw.replace(/\D+/g, "");
  if (!digits) return "";
  if (digits.startsWith("1")) return `+${digits}`;
  if (digits.length === 10) return `+1${digits}`;
  return `+${digits}`;
}

function formatUS(e164: string): string {
  const m = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (!m) return e164 || "—";
  return `+1 (${m[1]}) ${m[2]}-${m[3]}`;
}
