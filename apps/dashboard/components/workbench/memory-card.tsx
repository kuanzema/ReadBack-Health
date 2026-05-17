import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fetchPatientMemories, type Memory } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { Patient } from "@/lib/types";

interface MemoryCardProps {
  patient: Patient;
}

interface MemoryView {
  id: string;
  title: string;
  content: string;
  source: string;
  date: string;
}

export async function MemoryCard({ patient }: MemoryCardProps) {
  const result = await loadMemories(patient);
  const sourceLabel = result.source === "live" ? "Live" : "Fallback";
  const sourceVariant = result.source === "live" ? "default" : "outline";

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Supermemory Recall</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge variant={sourceVariant} className="text-[10px]">
              {sourceLabel}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {result.memories.length}
            </Badge>
          </div>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          {result.source === "live"
            ? "Persistent memory across prior contacts"
            : result.error
            ? `Live API unreachable (${result.error}) — showing local heuristic`
            : "Local heuristic"}
        </p>
      </CardHeader>
      <CardContent>
        {result.memories.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No memories yet — they&rsquo;ll appear here after the first call.
          </p>
        ) : (
          <ul className="space-y-3">
            {result.memories.map((m) => (
              <li key={m.id} className="border-l-2 border-primary/40 pl-3">
                {m.title && (
                  <p className="text-xs font-semibold text-foreground">{m.title}</p>
                )}
                <p className="mt-0.5 text-sm leading-snug">{m.content}</p>
                <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                  {m.source} &middot; {m.date}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

interface LoadResult {
  source: "live" | "heuristic";
  memories: MemoryView[];
  error?: string;
}

async function loadMemories(patient: Patient): Promise<LoadResult> {
  try {
    const items = await fetchPatientMemories(patient.id);
    return { source: "live", memories: items.map(toView) };
  } catch (e) {
    return {
      source: "heuristic",
      memories: deriveHeuristicMemories(patient),
      error: e instanceof Error ? e.message : "unknown error",
    };
  }
}

function toView(m: Memory): MemoryView {
  const sourceLabel = labelForSource(m.metadata.source);
  const dateRaw = (m.metadata.callDate as string | undefined) ?? m.updatedAt ?? m.createdAt;
  return {
    id: m.id,
    title: m.title?.trim() || sourceLabel,
    content: m.content,
    source: sourceLabel,
    date: dateRaw ? formatDate(dateRaw) : "—",
  };
}

function labelForSource(source: string | undefined): string {
  switch (source) {
    case "chart_note":
      return "Chart note";
    case "call_transcript":
      return "Call summary";
    case "live_call":
      return "Live call";
    default:
      return source ?? "Memory";
  }
}

function deriveHeuristicMemories(patient: Patient): MemoryView[] {
  const out: MemoryView[] = [];

  if (patient.demographics.preferredLanguage && patient.demographics.preferredLanguage !== "English") {
    out.push({
      id: `lang-${patient.id}`,
      title: "Language preference",
      content: `Prefers ${patient.demographics.preferredLanguage}. Offer interpreter when calling.`,
      source: "Demographics",
      date: formatDate(patient.vitals.recordedDate),
    });
  }

  for (const t of patient.callTranscripts) {
    const content = summarizeTranscript(t.dialogue.map((d) => d.text).join(" "));
    if (content) {
      out.push({
        id: t.id,
        title: t.type,
        content,
        source: t.type,
        date: formatDate(t.date),
      });
    }
  }

  return out.slice(0, 5);
}

function summarizeTranscript(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("weight") && lower.includes("pound")) {
    return "Patient self-monitors weight and reports gains to nurse line. Daughter helps with the log.";
  }
  if (lower.includes("iron")) {
    return "Iron pills cause GI upset; tolerated better at night with vitamin C.";
  }
  if (lower.includes("potassium")) {
    return "Watching dietary potassium; cut out OJ and bananas per dietitian guidance.";
  }
  if (lower.includes("cholesterol") || lower.includes("ldl")) {
    return "Cholesterol management active — open to dose increases for statin.";
  }
  if (lower.includes("asthma") || lower.includes("inhaler") || lower.includes("wheez")) {
    return "Mom manages controller + rescue inhalers; school has action plan on file.";
  }
  if (lower.includes("acl") || lower.includes("crutch") || lower.includes("surgery")) {
    return "Pre-op for ACL reconstruction; mom drives to appointments.";
  }
  if (lower.includes("blood thinner") || lower.includes("clopidogrel")) {
    return "On clopidogrel (not aspirin) post-MI; spouse helps keep med schedule.";
  }
  if (lower.includes("phlegm") || lower.includes("copd")) {
    return "Recent COPD exacerbation managed outpatient; son helps with rides.";
  }
  if (lower.includes("sertraline") || lower.includes("therapy")) {
    return "Stable on sertraline + weekly therapy; refills around quarterly visits.";
  }
  if (lower.includes("dialysis")) {
    return "Beginning dialysis planning conversations; spouse Samuel is the support contact.";
  }
  return "";
}
