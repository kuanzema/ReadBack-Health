/**
 * VoiceProvider abstraction. Shaped against four real provider implementations
 * (OpenAI Realtime, LiveKit, Vapi Web SDK, AgentPhone REST) so the seam is
 * proven, not hypothetical. See apps/dashboard/lib/voice/providers/*.ts.
 */

export type VoiceTarget =
  | { type: "browser" }
  | { type: "phone"; e164: string };

export type ConnectionState =
  | "idle"
  | "connecting"
  | "connected"
  | "failed"
  | "closed";

export type VoiceRole = "user" | "assistant";

export type VoiceEvent =
  | { type: "transcript.delta"; role: VoiceRole; text: string; final: boolean }
  | { type: "connection"; state: ConnectionState }
  | { type: "ice"; state: RTCIceConnectionState }
  | { type: "audio_level"; role: VoiceRole; rms: number }
  | { type: "error"; message: string; recoverable: boolean }
  | { type: "raw"; payload: unknown };

export interface VoiceSessionConfig {
  target: VoiceTarget;
  instructions: string;
  voice?: string;
  language?: "auto" | string;
  variables?: Record<string, string>;
  turnDetection?: { type: "server_vad"; threshold?: number };
}

export type ProviderId = "openai-realtime" | "vapi" | "livekit" | "agentphone";

export interface VoiceProvider {
  readonly id: ProviderId;
  readonly supportsTargets: VoiceTarget["type"][];
  connect(cfg: VoiceSessionConfig): Promise<void>;
  update(partial: Partial<VoiceSessionConfig>): void;
  setMicMuted(muted: boolean): void;
  disconnect(): Promise<void>;
  on(handler: (e: VoiceEvent) => void): () => void;
}

export interface ProviderDescriptor {
  id: ProviderId;
  label: string;
  status: "live" | "partial" | "stub";
  blurb: string;
  supportsTargets: VoiceTarget["type"][];
}

export const PROVIDERS: ProviderDescriptor[] = [
  {
    id: "openai-realtime",
    label: "OpenAI Realtime",
    status: "live",
    blurb: "gpt-realtime-2 via browser WebRTC. Natively multilingual.",
    supportsTargets: ["browser"],
  },
  {
    id: "livekit",
    label: "LiveKit",
    status: "partial",
    blurb:
      "Joins a LiveKit room and publishes your mic. Audio-back needs a livekit-agents Python worker.",
    supportsTargets: ["browser"],
  },
  {
    id: "vapi",
    label: "Vapi",
    status: "stub",
    blurb: "Wraps @vapi-ai/web. Uncomment after setting NEXT_PUBLIC_VAPI_PUBLIC_KEY.",
    supportsTargets: ["browser", "phone"],
  },
  {
    id: "agentphone",
    label: "AgentPhone",
    status: "stub",
    blurb: "Outbound PSTN via the existing Python backend. Needs SSE transcript endpoint.",
    supportsTargets: ["phone"],
  },
];
