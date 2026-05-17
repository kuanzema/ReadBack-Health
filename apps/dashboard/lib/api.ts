import "server-only";

const API_URL =
  process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export interface Memory {
  id: string;
  title: string | null;
  content: string;
  score?: number;
  metadata: {
    source?: string;
    backfillKey?: string;
    callDate?: string;
    callType?: string;
    [k: string]: unknown;
  };
  createdAt: string | null;
  updatedAt: string | null;
}

export async function fetchPatientMemories(patientId: string): Promise<Memory[]> {
  const r = await fetch(`${API_URL}/api/memory/${patientId}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw new Error(`memory fetch failed: HTTP ${r.status}`);
  const data: { items: Memory[] } = await r.json();
  return data.items;
}
