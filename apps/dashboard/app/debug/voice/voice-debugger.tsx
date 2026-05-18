"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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
import { Textarea } from "@/components/ui/textarea";
import { buildIntakePrompt } from "@/lib/voice/intake-prompt";
import { createAgentPhoneProvider } from "@/lib/voice/providers/agentphone";
import { createLiveKitProvider } from "@/lib/voice/providers/livekit";
import { createOpenAIRealtimeProvider } from "@/lib/voice/providers/openai-realtime";
import {
  PROVIDERS,
  type ConnectionState,
  type ProviderId,
  type VoiceEvent,
  type VoiceProvider,
  type VoiceSessionConfig,
  type VoiceTarget,
} from "@/lib/voice/providers/types";
import { createVapiProvider } from "@/lib/voice/providers/vapi";

interface PatientOption {
  id: string;
  firstName: string;
  lastName: string;
  preferredLanguage: string;
  dateOfBirth: string;
  allergies: string[];
  problems: string[];
  phone: string;
}

interface Props {
  patients: PatientOption[];
  defaultModel: string;
  defaultVoice: string;
}

interface TranscriptLine {
  id: string;
  role: "user" | "assistant";
  text: string;
  final: boolean;
  ts: number;
}

const VOICE_OPTIONS = [
  "marin",
  "cedar",
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "sage",
  "shimmer",
  "verse",
];

const LANGUAGE_OPTIONS = [
  { value: "auto", label: "Auto-detect (recommended)" },
  { value: "English", label: "Force English" },
  { value: "Spanish", label: "Force Spanish" },
  { value: "Mandarin", label: "Force Mandarin" },
  { value: "Vietnamese", label: "Force Vietnamese" },
  { value: "Arabic", label: "Force Arabic" },
];

const MAX_RAW_EVENTS = 50;

function patientToPatientLike(p: PatientOption | undefined) {
  if (!p) return undefined;
  return {
    demographics: {
      firstName: p.firstName,
      lastName: p.lastName,
      dateOfBirth: p.dateOfBirth,
      preferredLanguage: p.preferredLanguage,
    },
    allergies: p.allergies.map((substance) => ({ substance })),
    problemList: p.problems.map((condition) => ({ condition })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

export function VoiceDebugger({ patients, defaultVoice }: Props) {
  const [providerId, setProviderId] = useState<ProviderId>("openai-realtime");
  const [targetType, setTargetType] = useState<"browser" | "phone">("browser");
  const [phoneNumber, setPhoneNumber] = useState("");

  const [selectedPatientId, setSelectedPatientId] = useState<string>("");
  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId),
    [patients, selectedPatientId],
  );

  const [language, setLanguage] = useState<string>("auto");
  const [voice, setVoice] = useState<string>(defaultVoice);
  const [instructions, setInstructions] = useState<string>(() =>
    buildIntakePrompt({}),
  );
  const [connState, setConnState] = useState<ConnectionState>("idle");
  const [iceState, setIceState] = useState<RTCIceConnectionState | "">("");
  const [userRms, setUserRms] = useState(0);
  const [assistantRms, setAssistantRms] = useState(0);
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState<TranscriptLine[]>([]);
  const [rawEvents, setRawEvents] = useState<unknown[]>([]);
  const [showRaw, setShowRaw] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string>("");

  const providerRef = useRef<VoiceProvider | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const phaseRef = useRef<"idle" | "connecting" | "connected" | "closing">("idle");
  const transcriptCountRef = useRef(0);

  const providerDescriptor = PROVIDERS.find((p) => p.id === providerId)!;

  // Keep instructions in sync with patient pick + language override.
  useEffect(() => {
    setInstructions(
      buildIntakePrompt({
        patient: patientToPatientLike(selectedPatient),
        forceLanguage: language === "auto" ? undefined : language,
      }),
    );
  }, [selectedPatient, language]);

  // Force target to "browser" when provider only supports browser; force "phone"
  // when only phone. Keep both selectable when provider supports both (Vapi).
  useEffect(() => {
    const supports = providerDescriptor.supportsTargets;
    if (supports.length === 1) {
      setTargetType(supports[0]);
    } else if (!supports.includes(targetType)) {
      setTargetType(supports[0]);
    }
  }, [providerDescriptor, targetType]);

  const handleEvent = useCallback((ev: VoiceEvent) => {
    switch (ev.type) {
      case "connection":
        setConnState(ev.state);
        if (ev.state === "connected") {
          phaseRef.current = "connected";
        } else if (ev.state === "closed" || ev.state === "failed") {
          phaseRef.current = "idle";
        }
        break;
      case "ice":
        setIceState(ev.state);
        break;
      case "audio_level":
        if (ev.role === "user") setUserRms(ev.rms);
        else setAssistantRms(ev.rms);
        break;
      case "transcript.delta": {
        setTranscript((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === ev.role && !last.final && !ev.final) {
            // accumulate partials
            const merged = { ...last, text: last.text + ev.text };
            return [...prev.slice(0, -1), merged];
          }
          if (last && last.role === ev.role && !last.final && ev.final) {
            // finalise partial with full text
            const merged = { ...last, text: ev.text || last.text, final: true };
            return [...prev.slice(0, -1), merged];
          }
          const id = `t-${++transcriptCountRef.current}`;
          return [...prev, { id, role: ev.role, text: ev.text, final: ev.final, ts: Date.now() }];
        });
        break;
      }
      case "error":
        setErrorMsg(ev.message);
        break;
      case "raw":
        setRawEvents((prev) => {
          const next = [ev.payload, ...prev];
          return next.slice(0, MAX_RAW_EVENTS);
        });
        break;
    }
  }, []);

  const buildSessionConfig = useCallback((): VoiceSessionConfig => {
    const target: VoiceTarget =
      targetType === "phone" ? { type: "phone", e164: phoneNumber } : { type: "browser" };
    return {
      target,
      instructions,
      voice,
      language: language === "auto" ? "auto" : language,
      variables: selectedPatient
        ? {
            patient_first_name: selectedPatient.firstName,
            patient_last_name: selectedPatient.lastName,
            patient_preferred_language: selectedPatient.preferredLanguage,
          }
        : undefined,
    };
  }, [targetType, phoneNumber, instructions, voice, language, selectedPatient]);

  const buildProvider = useCallback((): VoiceProvider => {
    const audioEl = audioElRef.current;
    if (!audioEl) throw new Error("audio element not mounted");
    switch (providerId) {
      case "openai-realtime":
        return createOpenAIRealtimeProvider({ audioElement: audioEl });
      case "livekit":
        return createLiveKitProvider({ audioElement: audioEl });
      case "vapi":
        return createVapiProvider();
      case "agentphone":
        return createAgentPhoneProvider();
    }
  }, [providerId]);

  async function handleConnect() {
    if (phaseRef.current !== "idle") return;
    setErrorMsg("");
    setTranscript([]);
    setRawEvents([]);
    phaseRef.current = "connecting";

    try {
      const provider = buildProvider();
      providerRef.current = provider;
      provider.on(handleEvent);

      if (targetType === "phone" && !phoneNumber.trim()) {
        throw new Error("phone target requires an e164 number");
      }

      // Safari/iOS: AudioContext.resume() needs to be called inside a user gesture.
      audioElRef.current?.play().catch(() => {});

      await provider.connect(buildSessionConfig());
    } catch (err) {
      phaseRef.current = "idle";
      setErrorMsg(err instanceof Error ? err.message : "connect failed");
    }
  }

  async function handleDisconnect() {
    if (!providerRef.current) return;
    phaseRef.current = "closing";
    try {
      await providerRef.current.disconnect();
    } finally {
      providerRef.current = null;
      phaseRef.current = "idle";
    }
  }

  function handleApplyConfig() {
    if (!providerRef.current) return;
    providerRef.current.update({ instructions, voice });
  }

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    providerRef.current?.setMicMuted(next);
  }

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      providerRef.current?.disconnect().catch(() => {});
      providerRef.current = null;
    };
  }, []);

  const isBrowserHttp =
    typeof window !== "undefined" &&
    window.location.protocol !== "https:" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1";

  return (
    <div className="space-y-6">
      {isBrowserHttp && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <strong>Warning:</strong> browsers block <code>getUserMedia</code> on
          non-HTTPS origins. Run via localhost or HTTPS.
        </div>
      )}

      <audio ref={audioElRef} autoPlay playsInline hidden />

      <ProviderTargetCard
        providerId={providerId}
        onProviderChange={(id) => {
          if (phaseRef.current !== "idle") return;
          setProviderId(id);
        }}
        targetType={targetType}
        onTargetChange={setTargetType}
        phoneNumber={phoneNumber}
        onPhoneChange={setPhoneNumber}
        disabled={phaseRef.current !== "idle"}
      />

      <ConnectionCard
        state={connState}
        ice={iceState}
        userRms={userRms}
        assistantRms={assistantRms}
        muted={muted}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onToggleMute={handleToggleMute}
        providerLabel={providerDescriptor.label}
        showAudioMeters={targetType === "browser"}
      />

      {errorMsg && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs">
          <strong className="text-destructive">Error:</strong> {errorMsg}
        </div>
      )}

      <SessionConfigCard
        patients={patients}
        selectedPatientId={selectedPatientId}
        onSelectPatient={setSelectedPatientId}
        language={language}
        onLanguageChange={setLanguage}
        voice={voice}
        onVoiceChange={setVoice}
        instructions={instructions}
        onInstructionsChange={setInstructions}
        onApply={handleApplyConfig}
        applyDisabled={phaseRef.current !== "connected"}
      />

      <TranscriptCard transcript={transcript} onClear={() => setTranscript([])} />

      <RawEventsCard
        events={rawEvents}
        expanded={showRaw}
        onToggle={() => setShowRaw(!showRaw)}
        onClear={() => setRawEvents([])}
      />
    </div>
  );
}

function ProviderTargetCard({
  providerId,
  onProviderChange,
  targetType,
  onTargetChange,
  phoneNumber,
  onPhoneChange,
  disabled,
}: {
  providerId: ProviderId;
  onProviderChange: (id: ProviderId) => void;
  targetType: "browser" | "phone";
  onTargetChange: (t: "browser" | "phone") => void;
  phoneNumber: string;
  onPhoneChange: (s: string) => void;
  disabled: boolean;
}) {
  const descriptor = PROVIDERS.find((p) => p.id === providerId)!;
  const supports = descriptor.supportsTargets;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Provider</CardTitle>
        <CardDescription>
          Switch implementations to test the abstraction. Only OpenAI Realtime
          fully connects in Phase 1.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Provider
            </label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-50"
              value={providerId}
              onChange={(e) => onProviderChange(e.target.value as ProviderId)}
              disabled={disabled}
            >
              {PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.status})
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-muted-foreground">{descriptor.blurb}</p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Target
            </label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm disabled:opacity-50"
              value={targetType}
              onChange={(e) => onTargetChange(e.target.value as "browser" | "phone")}
              disabled={disabled || supports.length === 1}
            >
              {supports.includes("browser") && <option value="browser">browser (mic + speakers)</option>}
              {supports.includes("phone") && <option value="phone">phone (outbound PSTN)</option>}
            </select>
            {targetType === "phone" && (
              <Input
                className="mt-2"
                placeholder="+15551234567"
                value={phoneNumber}
                onChange={(e) => onPhoneChange(e.target.value)}
                disabled={disabled}
              />
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ConnectionCard({
  state,
  ice,
  userRms,
  assistantRms,
  muted,
  onConnect,
  onDisconnect,
  onToggleMute,
  providerLabel,
  showAudioMeters,
}: {
  state: ConnectionState;
  ice: RTCIceConnectionState | "";
  userRms: number;
  assistantRms: number;
  muted: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onToggleMute: () => void;
  providerLabel: string;
  showAudioMeters: boolean;
}) {
  const variant =
    state === "connected" ? "default" : state === "failed" ? "destructive" : "outline";
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Connection ({providerLabel})</CardTitle>
          <div className="flex items-center gap-1.5">
            <Badge variant={variant}>{state}</Badge>
            {ice && <Badge variant="outline">ice: {ice}</Badge>}
          </div>
        </div>
        <CardDescription>
          Connect to start streaming audio. Speak naturally — the assistant
          listens between your turns via server-side VAD.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {showAudioMeters && (
          <div className="space-y-2">
            <LevelMeter label="You" rms={userRms} />
            <LevelMeter label="Assistant" rms={assistantRms} />
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {state !== "connected" && state !== "connecting" && (
            <Button onClick={onConnect} size="sm">
              Connect
            </Button>
          )}
          {state === "connecting" && (
            <Button disabled size="sm">
              Connecting…
            </Button>
          )}
          {(state === "connected" || state === "connecting") && (
            <Button onClick={onDisconnect} size="sm" variant="outline">
              Disconnect
            </Button>
          )}
          {showAudioMeters && state === "connected" && (
            <Button onClick={onToggleMute} size="sm" variant="outline">
              {muted ? "Unmute mic" : "Mute mic"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function LevelMeter({ label, rms }: { label: string; rms: number }) {
  const pct = Math.min(100, Math.round(rms * 400));
  return (
    <div className="flex items-center gap-2">
      <span className="w-20 text-xs text-muted-foreground">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-foreground/60 transition-[width] duration-100"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-10 text-right text-[10px] tabular-nums text-muted-foreground">
        {pct}
      </span>
    </div>
  );
}

function SessionConfigCard({
  patients,
  selectedPatientId,
  onSelectPatient,
  language,
  onLanguageChange,
  voice,
  onVoiceChange,
  instructions,
  onInstructionsChange,
  onApply,
  applyDisabled,
}: {
  patients: PatientOption[];
  selectedPatientId: string;
  onSelectPatient: (id: string) => void;
  language: string;
  onLanguageChange: (s: string) => void;
  voice: string;
  onVoiceChange: (s: string) => void;
  instructions: string;
  onInstructionsChange: (s: string) => void;
  onApply: () => void;
  applyDisabled: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Session config</CardTitle>
        <CardDescription>
          Changing these while connected applies a fresh <code>session.update</code>.
          The intake prompt rebuilds automatically when you pick a patient or
          force a language.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Patient
            </label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={selectedPatientId}
              onChange={(e) => onSelectPatient(e.target.value)}
            >
              <option value="">(none — crowd intake)</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.firstName} {p.lastName} ({p.preferredLanguage})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Language
            </label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value)}
            >
              {LANGUAGE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">
              Voice
            </label>
            <select
              className="w-full rounded-md border bg-background px-3 py-2 text-sm"
              value={voice}
              onChange={(e) => onVoiceChange(e.target.value)}
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-muted-foreground">
            System instructions
          </label>
          <Textarea
            rows={10}
            value={instructions}
            onChange={(e) => onInstructionsChange(e.target.value)}
            className="font-mono text-xs"
          />
        </div>
        <Button size="sm" onClick={onApply} disabled={applyDisabled}>
          Apply
        </Button>
      </CardContent>
    </Card>
  );
}

function TranscriptCard({
  transcript,
  onClear,
}: {
  transcript: TranscriptLine[];
  onClear: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Transcript</CardTitle>
          <Button size="sm" variant="outline" onClick={onClear}>
            Clear
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {transcript.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No turns yet. Connect and start speaking.
          </p>
        ) : (
          <ul className="space-y-2">
            {transcript.map((t) => (
              <li
                key={t.id}
                className={
                  t.role === "user"
                    ? "rounded-md border border-blue-500/30 bg-blue-500/5 p-2 text-xs"
                    : "rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 text-xs"
                }
              >
                <div className="mb-0.5 flex items-center justify-between gap-2">
                  <strong className="text-[10px] uppercase tracking-wide">
                    {t.role}
                  </strong>
                  {!t.final && (
                    <Badge variant="outline" className="text-[10px]">
                      partial
                    </Badge>
                  )}
                </div>
                <p className="whitespace-pre-wrap">{t.text || <em className="opacity-50">(empty)</em>}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function RawEventsCard({
  events,
  expanded,
  onToggle,
  onClear,
}: {
  events: unknown[];
  expanded: boolean;
  onToggle: () => void;
  onClear: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base">Raw events ({events.length})</CardTitle>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={onClear}>
              Clear
            </Button>
            <Button size="sm" variant="outline" onClick={onToggle}>
              {expanded ? "Hide" : "Show"}
            </Button>
          </div>
        </div>
        <CardDescription>
          Last {events.length} payloads from the provider's data channel — useful
          when transcripts go silent.
        </CardDescription>
      </CardHeader>
      {expanded && (
        <CardContent>
          {events.length === 0 ? (
            <p className="text-xs text-muted-foreground">No events yet.</p>
          ) : (
            <pre className="max-h-96 overflow-auto rounded-md border bg-muted/30 p-2 text-[10px] leading-snug">
              {events.map((e, i) => (
                <div key={i} className="border-b border-border/40 py-1 last:border-0">
                  {JSON.stringify(e, null, 2)}
                </div>
              ))}
            </pre>
          )}
        </CardContent>
      )}
    </Card>
  );
}
