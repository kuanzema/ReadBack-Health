"use client";

import { useEffect, useRef, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCallSession } from "@/lib/call-session";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const DEBOUNCE_MS = 600;
const MIN_QUERY_LEN = 12;

interface RelevantMemory {
  id: string;
  title: string | null;
  content: string;
  score?: number;
  metadata?: { source?: string; backfillKey?: string };
}

/**
 * Surfaces the top-3 patient memories semantically relevant to the latest
 * thing said on the live call. Renders inline between CallControls and the
 * memory/transcript grid; only appears during status === "in_progress".
 *
 * The "demo moment" — as the patient mentions weight gain or a med name,
 * Supermemory surfaces the prior call where that came up.
 */
export function LiveContext() {
  const { status, patientId, currentUtterance } = useCallSession();
  const [hits, setHits] = useState<RelevantMemory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastSearched = useRef<string>("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (status !== "in_progress" || !patientId || !currentUtterance) return;
    const text = currentUtterance.text.trim();
    if (text.length < MIN_QUERY_LEN) return;
    if (text === lastSearched.current) return;

    // Abort any in-flight search BEFORE scheduling the new one so
    // out-of-order responses can't overwrite the latest result.
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    const t = window.setTimeout(async () => {
      if (ac.signal.aborted) return;
      lastSearched.current = text;
      setLoading(true);
      setError(null);
      try {
        const r = await fetch(`${API_URL}/api/memory/${patientId}/search`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: text, limit: 3 }),
          signal: ac.signal,
        });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = await r.json();
        if (!ac.signal.aborted) setHits(data.items ?? []);
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setError(e instanceof Error ? e.message : "search failed");
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(t);
      ac.abort();
    };
  }, [status, patientId, currentUtterance]);

  if (status !== "in_progress") return null;

  const speaker = currentUtterance?.isPatient ? "patient" : "clinician";

  return (
    <Card className="border-primary/30 bg-primary/[0.03]">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-sm">Relevant context</CardTitle>
          <Badge variant="outline" className="text-[10px]">
            Supermemory · live
          </Badge>
        </div>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          {currentUtterance
            ? `Searching on what the ${speaker} just said`
            : "Waiting for the call to start…"}
        </p>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-xs text-muted-foreground">No semantic search available ({error})</p>
        ) : hits.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {loading ? "Searching memory…" : "No relevant memory found yet."}
          </p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-3">
            {hits.map((h) => (
              <li
                key={h.id}
                className="rounded-md border bg-card p-2.5 text-xs leading-snug"
              >
                {h.title && (
                  <p className="text-[10px] font-semibold text-foreground">{h.title}</p>
                )}
                <p className="mt-1 text-muted-foreground">{truncate(h.content, 160)}</p>
                {typeof h.score === "number" && (
                  <p className="mt-1 text-[9px] uppercase tracking-wider text-muted-foreground/70">
                    score {h.score.toFixed(2)}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function truncate(s: string, n: number): string {
  s = s.trim();
  return s.length <= n ? s : s.slice(0, n - 1).trimEnd() + "…";
}
