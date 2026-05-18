"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface Intake {
  id: string;
  name: string;
  intake_at: string;
  reason: string;
  email?: string | null;
}

interface Tool {
  name: string;
  description: string;
  path: string;
  fullUrl: string;
}

interface SetupGap {
  key: string;
  label: string;
  hint: string;
}

interface Props {
  e164: string;
  displayNumber: string;
  agentId: string;
  transferTo: string;
  hasToolToken: boolean;
  publicAppUrl: string;
  setupGaps: SetupGap[];
  beginMessage: string;
  promptText: string;
  tools: Tool[];
  initialIntakes: Intake[];
  supabaseOk: boolean;
  supabaseError: string | null;
}

interface ToolStatus {
  name: string;
  status: number | null;
  ms: number | null;
  err?: string;
}

export function DemoLine({
  e164,
  displayNumber,
  agentId,
  transferTo,
  hasToolToken,
  publicAppUrl,
  setupGaps,
  beginMessage,
  promptText,
  tools,
  initialIntakes,
  supabaseOk,
  supabaseError,
}: Props) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [intakes, setIntakes] = useState(initialIntakes);
  const [refreshing, setRefreshing] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [showWiring, setShowWiring] = useState(false);
  const [toolStatuses, setToolStatuses] = useState<ToolStatus[]>(
    tools.map((t) => ({ name: t.name, status: null, ms: null })),
  );

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      /* tel/mailto links still work */
    }
  }

  async function refresh() {
    setRefreshing(true);
    try {
      const r = await fetch("/api/demo/intakes", { cache: "no-store" });
      if (r.ok) {
        const data = (await r.json()) as { intakes: Intake[] };
        setIntakes(data.intakes ?? []);
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function probeTools() {
    const results: ToolStatus[] = await Promise.all(
      tools.map(async (t) => {
        const t0 = performance.now();
        try {
          const r = await fetch(t.path, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
            signal: AbortSignal.timeout(4000),
          });
          return {
            name: t.name,
            status: r.status,
            ms: Math.round(performance.now() - t0),
          };
        } catch (e) {
          return {
            name: t.name,
            status: null,
            ms: Math.round(performance.now() - t0),
            err: e instanceof Error ? e.message : "unknown",
          };
        }
      }),
    );
    setToolStatuses(results);
  }

  useEffect(() => {
    void probeTools();
    const t = window.setInterval(() => {
      void refresh();
    }, 5000);
    return () => window.clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      {/* Big phone number */}
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="px-8 py-10 text-center">
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
            Dial from any phone
          </p>
          <a
            href={e164 ? `tel:${e164}` : undefined}
            className="mt-3 block text-5xl font-semibold tracking-tight tabular-nums text-foreground hover:text-[var(--brand)] sm:text-6xl"
          >
            {displayNumber || "Number not configured"}
          </a>
          <div className="mt-6 flex items-center justify-center gap-2">
            <Button size="sm" onClick={() => copy(displayNumber, "phone")} disabled={!e164}>
              {copiedKey === "phone" ? "Copied!" : "Copy number"}
            </Button>
            {e164 && (
              <a
                href={`tel:${e164}`}
                className="inline-flex h-8 items-center justify-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                Call now
              </a>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Setup gaps */}
      {setupGaps.length > 0 && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base">Setup incomplete</CardTitle>
              <Badge variant="destructive">{setupGaps.length}</Badge>
            </div>
            <CardDescription>
              Aria won&rsquo;t fully work over the phone until these env vars are set
              and the AgentPhone console is reconfigured (see Sync below).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-xs">
              {setupGaps.map((gap) => (
                <li key={gap.key} className="border-l-2 border-amber-500 pl-3">
                  <p className="font-mono text-[11px] font-semibold text-foreground">
                    {gap.key}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">{gap.hint}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* AgentPhone wiring */}
      <Card>
        <CardHeader className="cursor-pointer select-none" onClick={() => setShowWiring((v) => !v)}>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">AgentPhone wiring</CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                setShowWiring((v) => !v);
              }}
              aria-expanded={showWiring}
              aria-label={showWiring ? "Collapse AgentPhone wiring" : "Expand AgentPhone wiring"}
            >
              {showWiring ? "Hide" : "Show"}
            </Button>
          </div>
          <CardDescription>
            What Aria is configured to do over the phone. Edits to{" "}
            <code>apps/call-agent/src/system-prompt.ts</code> do <strong>not</strong>{" "}
            auto-deploy — copy the prompt + tool URLs below into the AgentPhone
            console for agent <code>{agentId || "<unset>"}</code>.
          </CardDescription>
        </CardHeader>
        {showWiring && (
        <CardContent className="space-y-4">
          <dl className="grid gap-y-1.5 text-xs sm:grid-cols-[140px_1fr]">
            <dt className="text-muted-foreground">Agent id</dt>
            <dd className="font-mono">{agentId || "—"}</dd>
            <dt className="text-muted-foreground">Inbound number</dt>
            <dd className="font-mono">{displayNumber}</dd>
            <dt className="text-muted-foreground">Transfer destination</dt>
            <dd className="font-mono">{transferTo || "—"}</dd>
            <dt className="text-muted-foreground">Tool secret header</dt>
            <dd>
              {hasToolToken ? (
                <Badge variant="default">x-readback-tool-token set</Badge>
              ) : (
                <Badge variant="destructive">missing</Badge>
              )}
            </dd>
            <dt className="text-muted-foreground">Public app URL</dt>
            <dd className="break-all font-mono">{publicAppUrl}</dd>
          </dl>

          <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
                Begin message (first thing Aria says)
              </p>
              <Button size="sm" onClick={() => copy(beginMessage, "begin")}>
                {copiedKey === "begin" ? "Copied!" : "Copy"}
              </Button>
            </div>
            <p className="text-xs leading-relaxed text-foreground">{beginMessage}</p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Paste this into the AgentPhone agent&rsquo;s <code>begin_message</code> field
              (a.k.a. &ldquo;first message&rdquo; or &ldquo;greeting&rdquo;). If left at the default, the caller
              hears &ldquo;Welcome to the AgentPhone demo&rdquo; instead of Aria.
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                System prompt ({promptText.length.toLocaleString()} chars)
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowPrompt((v) => !v)}
                >
                  {showPrompt ? "Hide" : "Show"} prompt
                </Button>
                <Button size="sm" onClick={() => copy(promptText, "prompt")}>
                  {copiedKey === "prompt" ? "Copied!" : "Copy prompt"}
                </Button>
              </div>
            </div>
            <p className="mb-2 text-[11px] text-muted-foreground">
              Paste into the AgentPhone agent&rsquo;s <code>system_prompt</code> field.
            </p>
            {showPrompt && (
              <pre className="scrollbar-thin max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-[11px] leading-snug whitespace-pre-wrap break-words">
                {promptText}
              </pre>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Tool routes ({tools.length})
            </p>
            <ul className="space-y-2">
              {tools.map((t) => {
                const probe = toolStatuses.find((s) => s.name === t.name);
                const ok = probe?.status !== null && probe?.status !== undefined && probe.status < 500;
                return (
                  <li key={t.name} className="rounded-md border bg-card p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-foreground">
                          {t.name}
                        </p>
                        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                          {t.description}
                        </p>
                        <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">
                          {t.fullUrl || t.path}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        {probe?.status === null ? (
                          <Badge variant="destructive">unreachable</Badge>
                        ) : probe?.status !== undefined ? (
                          <Badge variant={ok ? "default" : "destructive"}>
                            HTTP {probe.status}
                          </Badge>
                        ) : (
                          <Badge variant="outline">…</Badge>
                        )}
                        {probe?.ms !== null && probe?.ms !== undefined && (
                          <span className="text-[10px] text-muted-foreground tabular-nums">
                            {probe.ms}ms
                          </span>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 px-2 text-[10px]"
                          onClick={() => copy(t.fullUrl || t.path, t.name)}
                        >
                          {copiedKey === t.name ? "✓" : "Copy URL"}
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] text-muted-foreground">
              POST {`{}`} probe shows whether routes respond at all. 400 = up
              (rejecting empty body, expected). 401 = missing tool token. 5xx =
              real error.
            </p>
          </div>
        </CardContent>
        )}
      </Card>

      {/* What happens (summary) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">What Aria does when you call</CardTitle>
          <CardDescription>
            Plain-English summary. Full branching logic is in the prompt above.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="ml-5 space-y-2 text-sm text-muted-foreground [counter-reset:step] [&>li]:list-none [&>li]:relative [&>li]:pl-6 [&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-0.5 [&>li]:before:flex [&>li]:before:h-4 [&>li]:before:w-4 [&>li]:before:items-center [&>li]:before:justify-center [&>li]:before:rounded-full [&>li]:before:bg-[var(--brand)] [&>li]:before:text-[9px] [&>li]:before:font-semibold [&>li]:before:text-background [&>li]:before:content-[counter(step)] [&>li]:[counter-increment:step]">
            <li>
              <span className="text-foreground">Aria greets you</span> with the
              begin message and asks for your first + last name.
            </li>
            <li>She asks &ldquo;what brings you in today?&rdquo; — one sentence (symptoms count).</li>
            <li>
              She asks for your <span className="text-foreground">email</span> and
              repeats it back once as a phrase — that&rsquo;s where the confirmation goes.
            </li>
            <li>
              She <span className="text-foreground">offers the next appointment time</span>
              {" "}from <code>appointments</code>. If you decline, she offers a second
              day as fallback. If you decline both, the front desk follows up.
            </li>
            <li>
              After hangup, the <span className="text-foreground">post-call webhook</span>
              {" "}parses the transcript, writes the row to Supabase, books the chosen
              slot, and sends the AgentMail confirmation.
            </li>
          </ol>
          <p className="mt-3 text-xs text-muted-foreground">
            Hosted-mode AgentPhone — Aria&rsquo;s prompt is purely conversational. All
            data persistence happens post-call via{" "}
            <code>/api/voice/agentphone-webhook</code>: transcript fetch →
            GPT-4o-mini extract → <code>create_patient</code> +{" "}
            <code>bookAppointment</code> + AgentMail send. Sync new prompts with{" "}
            <code>pnpm tsx scripts/sync-agentphone.ts</code>.
          </p>
        </CardContent>
      </Card>

      {/* Live intakes */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Live intakes from Supabase</CardTitle>
            <div className="flex items-center gap-1.5">
              {supabaseOk ? (
                <Badge variant="default">connected</Badge>
              ) : (
                <Badge variant="destructive">supabase down</Badge>
              )}
              <Badge variant="outline">{intakes.length}</Badge>
              <Button size="sm" variant="ghost" onClick={refresh} disabled={refreshing}>
                {refreshing ? "Refreshing…" : "Refresh"}
              </Button>
            </div>
          </div>
          <CardDescription>
            Polls every 5 seconds. Anyone who calls the demo line shows up here
            within seconds.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!supabaseOk ? (
            <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
              <strong className="text-destructive">Supabase error:</strong>{" "}
              {supabaseError}
            </p>
          ) : intakes.length === 0 ? (
            <p className="rounded-md border border-dashed border-border/70 bg-muted/30 p-4 text-center text-xs text-muted-foreground">
              No crowd intakes yet — be the first to call!
            </p>
          ) : (
            <ul className="space-y-2">
              {intakes.map((i) => (
                <li
                  key={i.id}
                  className="flex items-center justify-between gap-3 rounded-md border bg-card px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{i.name}</p>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {i.reason}
                    </p>
                    {i.email ? (
                      <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                        ✉ {i.email}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <Badge className="bg-emerald-500/15 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      New
                    </Badge>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {timeAgo(i.intake_at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function timeAgo(iso: string): string {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diff = (Date.now() - t) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}
