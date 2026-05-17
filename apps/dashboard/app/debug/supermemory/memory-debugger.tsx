"use client";

import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

interface MemoryItem {
  id: string;
  title: string | null;
  content: string;
  score?: number;
  metadata?: Record<string, unknown> & { source?: string };
  createdAt?: string | null;
  updatedAt?: string | null;
}

interface PatientOption {
  id: string;
  name: string;
}

interface Props {
  patients: PatientOption[];
  serverApiUrl: string;
  publicApiUrl: string;
}

interface HealthState {
  status: "idle" | "loading" | "ok" | "error";
  body?: { status?: string; demo_mode?: string };
  error?: string;
  latencyMs?: number;
}

export function MemoryDebugger({ patients, serverApiUrl, publicApiUrl }: Props) {
  const [patientId, setPatientId] = useState(patients[0]?.id ?? "");
  const [health, setHealth] = useState<HealthState>({ status: "idle" });

  useEffect(() => {
    void runHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runHealth() {
    setHealth({ status: "loading" });
    const t0 = performance.now();
    try {
      const r = await fetch(`${API_URL}/health`, {
        cache: "no-store",
        signal: AbortSignal.timeout(4000),
      });
      const body = await r.json();
      setHealth({
        status: r.ok ? "ok" : "error",
        body,
        latencyMs: Math.round(performance.now() - t0),
        error: r.ok ? undefined : `HTTP ${r.status}`,
      });
    } catch (e) {
      setHealth({
        status: "error",
        error: e instanceof Error ? e.message : "unknown",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }

  return (
    <div className="space-y-6">
      <ConnectionCard
        health={health}
        publicApiUrl={publicApiUrl}
        serverApiUrl={serverApiUrl}
        onRetry={runHealth}
      />

      <PatientPicker patients={patients} value={patientId} onChange={setPatientId} />

      <div className="grid gap-6 md:grid-cols-2">
        <ListMemoriesCard patientId={patientId} />
        <SemanticSearchCard patientId={patientId} />
      </div>

      <SaveMemoryCard patientId={patientId} />
    </div>
  );
}

function ConnectionCard({
  health,
  publicApiUrl,
  serverApiUrl,
  onRetry,
}: {
  health: HealthState;
  publicApiUrl: string;
  serverApiUrl: string;
  onRetry: () => void;
}) {
  const variant =
    health.status === "ok" ? "default" : health.status === "error" ? "destructive" : "outline";
  const label =
    health.status === "ok"
      ? "OK"
      : health.status === "error"
      ? "Down"
      : health.status === "loading"
      ? "Pinging…"
      : "Idle";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Connection</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge variant={variant}>{label}</Badge>
            {health.body?.demo_mode && (
              <Badge variant="outline">demo_mode: {health.body.demo_mode}</Badge>
            )}
            {typeof health.latencyMs === "number" && (
              <Badge variant="outline">{health.latencyMs}ms</Badge>
            )}
          </div>
        </div>
        <CardDescription>
          The dashboard talks to the API at the URL below. <code>demo_mode</code> tells you
          which Supermemory backend the API is using.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <dl className="grid gap-1 text-xs">
          <DlRow k="Browser API URL" v={publicApiUrl} />
          <DlRow k="Server-side API URL" v={serverApiUrl} />
          {health.body?.status && <DlRow k="API /health status" v={health.body.status} />}
          {health.error && <DlRow k="Error" v={health.error} />}
        </dl>
        <div className="flex gap-2">
          <Button size="sm" onClick={onRetry} disabled={health.status === "loading"}>
            Re-test connection
          </Button>
          <a
            href={`${publicApiUrl}/docs`}
            target="_blank"
            rel="noreferrer"
            className="text-xs underline-offset-2 hover:underline text-muted-foreground self-center"
          >
            Open /docs ↗
          </a>
        </div>
        {health.body?.demo_mode === "fallback" && (
          <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-2 text-xs">
            <strong>Heads up:</strong> demo_mode is <code>fallback</code> — Supermemory calls
            are returning in-memory stubs, not real data. Set <code>SUPERMEMORY_API_KEY</code>{" "}
            and <code>DEMO_MODE=hybrid</code> (or <code>live</code>) in the root{" "}
            <code>.env.local</code>, then restart the API.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function PatientPicker({
  patients,
  value,
  onChange,
}: {
  patients: PatientOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Patient</CardTitle>
        <CardDescription>All probes below scope to this patient.</CardDescription>
      </CardHeader>
      <CardContent>
        <select
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        >
          {patients.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id} — {p.name}
            </option>
          ))}
        </select>
      </CardContent>
    </Card>
  );
}

function ListMemoriesCard({ patientId }: { patientId: string }) {
  const [state, setState] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    items?: MemoryItem[];
    error?: string;
    latencyMs?: number;
  }>({ status: "idle" });

  async function run() {
    setState({ status: "loading" });
    const t0 = performance.now();
    try {
      const r = await fetch(`${API_URL}/api/memory/${patientId}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      const body = (await r.json()) as { items: MemoryItem[] };
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setState({
        status: "ok",
        items: body.items,
        latencyMs: Math.round(performance.now() - t0),
      });
    } catch (e) {
      setState({
        status: "error",
        error: e instanceof Error ? e.message : "unknown",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">1. List all memories</CardTitle>
          {state.status === "ok" && state.items && (
            <Badge variant="outline">{state.items.length} items</Badge>
          )}
        </div>
        <CardDescription>
          <code>GET /api/memory/{patientId || "{id}"}</code>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button size="sm" onClick={run} disabled={!patientId || state.status === "loading"}>
          {state.status === "loading" ? "Fetching…" : "Fetch memories"}
        </Button>
        <Outcome
          status={state.status}
          error={state.error}
          latencyMs={state.latencyMs}
          empty={state.items?.length === 0 ? "No memories yet for this patient." : undefined}
        />
        {state.items && state.items.length > 0 && <MemoryList items={state.items} />}
      </CardContent>
    </Card>
  );
}

function SemanticSearchCard({ patientId }: { patientId: string }) {
  const [query, setQuery] = useState("weight gain and feeling tired");
  const [state, setState] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    items?: MemoryItem[];
    error?: string;
    latencyMs?: number;
  }>({ status: "idle" });

  async function run() {
    setState({ status: "loading" });
    const t0 = performance.now();
    try {
      const r = await fetch(`${API_URL}/api/memory/${patientId}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, limit: 5 }),
        signal: AbortSignal.timeout(8000),
      });
      const body = (await r.json()) as { items: MemoryItem[] };
      if (!r.ok) {
        const detail =
          typeof (body as unknown as { detail?: string }).detail === "string"
            ? (body as unknown as { detail: string }).detail
            : `HTTP ${r.status}`;
        throw new Error(detail);
      }
      setState({
        status: "ok",
        items: body.items,
        latencyMs: Math.round(performance.now() - t0),
      });
    } catch (e) {
      setState({
        status: "error",
        error: e instanceof Error ? e.message : "unknown",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">2. Semantic search</CardTitle>
          {state.status === "ok" && state.items && (
            <Badge variant="outline">{state.items.length} hits</Badge>
          )}
        </div>
        <CardDescription>
          <code>POST /api/memory/{patientId || "{id}"}/search</code>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="search query"
        />
        <Button
          size="sm"
          onClick={run}
          disabled={!patientId || !query.trim() || state.status === "loading"}
        >
          {state.status === "loading" ? "Searching…" : "Run search"}
        </Button>
        <Outcome
          status={state.status}
          error={state.error}
          latencyMs={state.latencyMs}
          empty={state.items?.length === 0 ? "No semantic hits for this query." : undefined}
        />
        {state.items && state.items.length > 0 && <MemoryList items={state.items} showScore />}
      </CardContent>
    </Card>
  );
}

function SaveMemoryCard({ patientId }: { patientId: string }) {
  const [content, setContent] = useState(
    "Debug ping — saved from the Supermemory debug page to verify the round-trip.",
  );
  const [state, setState] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    savedId?: string;
    error?: string;
    latencyMs?: number;
  }>({ status: "idle" });

  async function run() {
    setState({ status: "loading" });
    const t0 = performance.now();
    try {
      const r = await fetch(`${API_URL}/api/memory/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId,
          content,
          metadata: { source: "debug_page", savedAt: new Date().toISOString() },
        }),
        signal: AbortSignal.timeout(10000),
      });
      const body = (await r.json()) as { success?: boolean; id?: string; detail?: string };
      if (!r.ok || body.success !== true) {
        throw new Error(body.detail ?? `HTTP ${r.status}`);
      }
      setState({
        status: "ok",
        savedId: body.id,
        latencyMs: Math.round(performance.now() - t0),
      });
    } catch (e) {
      setState({
        status: "error",
        error: e instanceof Error ? e.message : "unknown",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">3. Save a memory (round-trip)</CardTitle>
          {state.savedId && <Badge variant="outline">id: {state.savedId.slice(0, 8)}…</Badge>}
        </div>
        <CardDescription>
          <code>POST /api/memory/save</code> · After it saves, click <em>Fetch memories</em>{" "}
          above to confirm it appears.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <textarea
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          rows={3}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <Button
          size="sm"
          onClick={run}
          disabled={!patientId || !content.trim() || state.status === "loading"}
        >
          {state.status === "loading" ? "Saving…" : "Save memory"}
        </Button>
        <Outcome
          status={state.status}
          error={state.error}
          latencyMs={state.latencyMs}
          okMessage={state.savedId ? `Saved as ${state.savedId}` : undefined}
        />
      </CardContent>
    </Card>
  );
}

function MemoryList({ items, showScore }: { items: MemoryItem[]; showScore?: boolean }) {
  return (
    <ul className="space-y-2">
      {items.map((m) => (
        <li key={m.id} className="rounded-md border bg-card p-2.5 text-xs leading-snug">
          <div className="flex items-center justify-between gap-2">
            {m.title && <p className="font-semibold">{m.title}</p>}
            <div className="flex items-center gap-1">
              {showScore && typeof m.score === "number" && (
                <Badge variant="outline" className="text-[10px]">
                  {m.score.toFixed(3)}
                </Badge>
              )}
              {m.metadata?.source && (
                <Badge variant="outline" className="text-[10px]">
                  {String(m.metadata.source)}
                </Badge>
              )}
            </div>
          </div>
          <p className="mt-1 text-muted-foreground">{m.content}</p>
          <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground/70">
            {m.id}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Outcome({
  status,
  error,
  latencyMs,
  okMessage,
  empty,
}: {
  status: "idle" | "loading" | "ok" | "error";
  error?: string;
  latencyMs?: number;
  okMessage?: string;
  empty?: string;
}) {
  if (status === "idle") return null;
  if (status === "loading") return null;
  if (status === "error") {
    return (
      <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
        <strong className="text-destructive">Failed:</strong> {error}
        {typeof latencyMs === "number" && (
          <span className="ml-2 text-muted-foreground">({latencyMs}ms)</span>
        )}
      </p>
    );
  }
  return (
    <p className="text-xs text-muted-foreground">
      {okMessage ?? empty ?? "OK."}
      {typeof latencyMs === "number" && <span className="ml-1">({latencyMs}ms)</span>}
    </p>
  );
}

function DlRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="grid grid-cols-[160px_1fr] gap-2">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="font-mono">{v}</dd>
    </div>
  );
}
