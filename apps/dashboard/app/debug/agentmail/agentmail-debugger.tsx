"use client";

import { useEffect, useMemo, useState } from "react";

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

interface PatientOption {
  id: string;
  name: string;
  email: string;
  phone: string;
}

interface Props {
  patients: PatientOption[];
  publicFollowupUrl: string;
  serverFollowupUrl: string;
}

interface HealthState {
  status: "idle" | "loading" | "ok" | "error";
  body?: { ok?: boolean; service?: string };
  error?: string;
  latencyMs?: number;
}

interface FollowUpResult {
  result_id: string;
  call_id: string;
  patient_id: string;
  appointment_id: string;
  requested_channel?: "email" | "sms";
  resolved_channel: "email" | "sms";
  followup_reason: string;
  status: "pending" | "sent" | "failed" | "skipped_duplicate";
  provider: "mock" | "agentphone" | "agentmail";
  idempotency_key: string;
  provider_message_id?: string;
  created_at: string;
  sent_at?: string;
  error_code?: string;
  error_message?: string;
}

const DEFAULT_SUMMARY =
  "Appointment confirmed. Patient requested email confirmation in English.";

export function AgentMailDebugger({
  patients,
  publicFollowupUrl,
}: Props) {
  const [patientId, setPatientId] = useState(patients[0]?.id ?? "");
  const [channel, setChannel] = useState<"email" | "sms">("email");
  const [language, setLanguage] = useState<"en" | "zh-CN">("en");
  const [recipient, setRecipient] = useState("");
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [health, setHealth] = useState<HealthState>({ status: "idle" });
  const [result, setResult] = useState<{
    status: "idle" | "loading" | "ok" | "error";
    data?: FollowUpResult;
    error?: string;
    detail?: unknown;
    latencyMs?: number;
  }>({ status: "idle" });

  const patient = useMemo(
    () => patients.find((p) => p.id === patientId),
    [patientId, patients],
  );

  // Auto-fill recipient when patient or channel changes
  useEffect(() => {
    if (!patient) return;
    setRecipient(channel === "email" ? patient.email : patient.phone);
  }, [patient, channel]);

  useEffect(() => {
    void runHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runHealth() {
    setHealth({ status: "loading" });
    const t0 = performance.now();
    try {
      const r = await fetch(`/api/followup/health`, {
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

  async function send() {
    if (!patient) return;
    setResult({ status: "loading" });
    const t0 = performance.now();

    const phoneE164 = normalizeToE164(recipient);
    const startAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const startDisplay = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(startAt));

    const body = {
      call_id: `debug-${Date.now()}`,
      patient_id: patient.id,
      patient_display_name: patient.name,
      requested_channel: channel,
      language,
      followup_reason: "appointment_confirmed",
      recipient:
        channel === "email"
          ? { email: recipient }
          : { phone_e164: phoneE164 ?? recipient },
      clinic: {
        name: "Ridgeline Health — Downtown Clinic",
        arrival_minutes_early: 15,
      },
      appointment: {
        appointment_id: `appt-debug-${patient.id}`,
        provider_name: "Dr. Anita Rao",
        location_name: "Downtown Clinic",
        start_at: startAt,
        start_display: startDisplay,
        copay_cents: 2500,
        currency: "USD" as const,
      },
      summary,
    };

    try {
      const r = await fetch(`/api/followup/followups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15000),
      });
      const data = await r.json();
      if (!r.ok) {
        setResult({
          status: "error",
          error: data.message ?? data.error ?? `HTTP ${r.status}`,
          detail: data,
          latencyMs: Math.round(performance.now() - t0),
        });
        return;
      }
      setResult({
        status: "ok",
        data: data.result as FollowUpResult,
        latencyMs: Math.round(performance.now() - t0),
      });
    } catch (e) {
      setResult({
        status: "error",
        error: e instanceof Error ? e.message : "unknown",
        latencyMs: Math.round(performance.now() - t0),
      });
    }
  }

  const canSend =
    !!patient && recipient.trim().length > 0 && summary.trim().length > 0;

  return (
    <div className="space-y-6">
      <ConnectionCard
        health={health}
        followupUrl={publicFollowupUrl}
        onRetry={runHealth}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Send a follow-up</CardTitle>
          <CardDescription>
            <code>POST {publicFollowupUrl}/followups</code>
            {" — "}
            payload is auto-built from the selected patient + clinic defaults.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Patient">
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id} — {p.name}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Channel">
            <div className="flex gap-2">
              <ChannelToggle
                value="email"
                current={channel}
                onClick={() => setChannel("email")}
              />
              <ChannelToggle
                value="sms"
                current={channel}
                onClick={() => setChannel("sms")}
              />
            </div>
          </Field>

          <Field label={channel === "email" ? "To (email)" : "To (phone E.164)"}>
            <Input
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder={channel === "email" ? "patient@example.com" : "+14155550123"}
            />
          </Field>

          <Field label="Language">
            <div className="flex gap-2">
              <ChannelToggle
                value="en"
                label="English"
                current={language}
                onClick={() => setLanguage("en")}
              />
              <ChannelToggle
                value="zh-CN"
                label="中文"
                current={language}
                onClick={() => setLanguage("zh-CN")}
              />
            </div>
          </Field>

          <div className="sm:col-span-2">
            <Field label="Summary (also used as template fill)">
              <textarea
                className="w-full rounded-md border bg-background px-3 py-2 text-sm"
                rows={2}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </Field>
          </div>

          <div className="sm:col-span-2 flex items-center gap-2">
            <Button size="sm" onClick={send} disabled={!canSend || result.status === "loading"}>
              {result.status === "loading" ? "Sending…" : `Send ${channel}`}
            </Button>
            {result.status === "ok" && (
              <Badge variant="outline">{result.latencyMs}ms</Badge>
            )}
          </div>

          {result.status === "ok" && result.data && (
            <div className="sm:col-span-2">
              <ResultPanel result={result.data} />
            </div>
          )}

          {result.status === "error" && (
            <div className="sm:col-span-2">
              <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs">
                <strong className="text-destructive">Failed:</strong> {result.error}
                {typeof result.latencyMs === "number" && (
                  <span className="ml-2 text-muted-foreground">({result.latencyMs}ms)</span>
                )}
              </p>
              {result.detail !== undefined && (
                <pre className="scrollbar-thin mt-2 max-h-48 overflow-auto rounded-md border bg-muted/30 p-2 text-[11px]">
                  {JSON.stringify(result.detail, null, 2)}
                </pre>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ConnectionCard({
  health,
  followupUrl,
  onRetry,
}: {
  health: HealthState;
  followupUrl: string;
  onRetry: () => void;
}) {
  const variant =
    health.status === "ok"
      ? "default"
      : health.status === "error"
      ? "destructive"
      : "outline";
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
          <CardTitle className="text-base">Follow-up service</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge variant={variant}>{label}</Badge>
            {health.body?.service && (
              <Badge variant="outline">{health.body.service}</Badge>
            )}
            {typeof health.latencyMs === "number" && (
              <Badge variant="outline">{health.latencyMs}ms</Badge>
            )}
          </div>
        </div>
        <CardDescription>
          Dashboard talks to <code>{followupUrl}</code>. The service routes to
          AgentMail for email and AgentPhone for SMS based on{" "}
          <code>FOLLOWUP_DELIVERY_PROVIDER</code>.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-center gap-2">
        <Button size="sm" onClick={onRetry} disabled={health.status === "loading"}>
          Re-test connection
        </Button>
        {health.error && (
          <p className="text-xs text-muted-foreground">{health.error}</p>
        )}
      </CardContent>
    </Card>
  );
}

function ResultPanel({ result }: { result: FollowUpResult }) {
  const ok = result.status === "sent";
  return (
    <div
      className={
        "rounded-md border p-3 text-xs " +
        (ok
          ? "border-primary/40 bg-primary/5"
          : "border-destructive/40 bg-destructive/5")
      }
    >
      <div className="mb-2 flex items-center gap-2">
        <Badge variant={ok ? "default" : "destructive"}>{result.status}</Badge>
        <Badge variant="outline">{result.provider}</Badge>
        <Badge variant="outline">{result.resolved_channel}</Badge>
      </div>
      <dl className="grid grid-cols-[140px_1fr] gap-x-2 gap-y-1 font-mono text-[11px]">
        <dt className="text-muted-foreground">result_id</dt>
        <dd>{result.result_id}</dd>
        <dt className="text-muted-foreground">idempotency_key</dt>
        <dd className="truncate">{result.idempotency_key}</dd>
        {result.provider_message_id && (
          <>
            <dt className="text-muted-foreground">provider_msg_id</dt>
            <dd>{result.provider_message_id}</dd>
          </>
        )}
        {result.sent_at && (
          <>
            <dt className="text-muted-foreground">sent_at</dt>
            <dd>{result.sent_at}</dd>
          </>
        )}
        {result.error_code && (
          <>
            <dt className="text-muted-foreground">error_code</dt>
            <dd>{result.error_code}</dd>
          </>
        )}
        {result.error_message && (
          <>
            <dt className="text-muted-foreground">error_message</dt>
            <dd>{result.error_message}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-xs">
      <span className="font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function ChannelToggle({
  value,
  current,
  onClick,
  label,
}: {
  value: string;
  current: string;
  onClick: () => void;
  label?: string;
}) {
  const active = value === current;
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "flex-1 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors " +
        (active
          ? "border-primary/60 bg-primary/10 text-foreground"
          : "border-border/60 bg-background text-muted-foreground hover:bg-muted/40")
      }
    >
      {label ?? value}
    </button>
  );
}

function normalizeToE164(input: string): string | null {
  const trimmed = input.trim();
  if (/^\+[1-9]\d{1,14}$/.test(trimmed)) return trimmed;
  const digits = trimmed.replace(/\D+/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}
