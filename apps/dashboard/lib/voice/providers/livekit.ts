"use client";

import type {
  ConnectionState,
  VoiceEvent,
  VoiceProvider,
  VoiceSessionConfig,
} from "./types";

interface LiveKitOptions {
  tokenEndpoint?: string;
  audioElement: HTMLAudioElement;
}

interface LiveKitTokenResponse {
  token: string;
  wsUrl: string;
  room: string;
}

/**
 * LiveKit provider — PARTIAL.
 *
 * The browser joins a LiveKit room and publishes its microphone. To hear an
 * agent talk back, a `livekit-agents` Python worker must also be connected to
 * the same room with OpenAI Realtime configured. Without the worker, this
 * provider still validates that:
 *   - the LiveKit JWT-minting endpoint works
 *   - the LiveKit websocket is reachable from the browser
 *   - mic capture + publishing succeed
 *
 * A 5-second timer emits a warning if no remote participant joins.
 */
export function createLiveKitProvider(options: LiveKitOptions): VoiceProvider {
  const handlers = new Set<(e: VoiceEvent) => void>();
  const tokenEndpoint = options.tokenEndpoint ?? "/api/voice/livekit-token";

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let room: any = null;
  let noAgentTimer: number | null = null;

  function emit(event: VoiceEvent) {
    for (const h of handlers) h(event);
  }

  function emitConnection(state: ConnectionState) {
    emit({ type: "connection", state });
  }

  return {
    id: "livekit",
    supportsTargets: ["browser"],

    async connect(cfg: VoiceSessionConfig): Promise<void> {
      void cfg;
      emitConnection("connecting");

      try {
        // Dynamic import — keeps livekit-client out of the bundle for paths
        // that never use it, and lets the build succeed even if the package
        // is not yet installed (failure surfaces at connect time only).
        const livekit = (await import("livekit-client").catch((err) => {
          throw new Error(
            "livekit-client is not installed. Run `npm i livekit-client livekit-server-sdk` in apps/dashboard/. " +
              (err instanceof Error ? err.message : ""),
          );
        })) as typeof import("livekit-client");

        const tokenRes = await fetch(tokenEndpoint, {
          method: "POST",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!tokenRes.ok) {
          const text = await tokenRes.text().catch(() => `HTTP ${tokenRes.status}`);
          throw new Error(`token endpoint ${tokenRes.status}: ${text}`);
        }
        const { token, wsUrl } = (await tokenRes.json()) as LiveKitTokenResponse;

        room = new livekit.Room({ adaptiveStream: true, dynacast: true });

        room.on(livekit.RoomEvent.ConnectionStateChanged, (state: string) => {
          if (state === "connected") emitConnection("connected");
          else if (state === "disconnected") emitConnection("closed");
          else if (state === "reconnecting") emitConnection("connecting");
        });

        room.on(
          livekit.RoomEvent.TrackSubscribed,
          (
            track: { kind: string; attach: (el: HTMLAudioElement) => void },
          ) => {
            if (track.kind === "audio") {
              track.attach(options.audioElement);
              if (noAgentTimer !== null) {
                window.clearTimeout(noAgentTimer);
                noAgentTimer = null;
              }
            }
          },
        );

        room.on(
          livekit.RoomEvent.DataReceived,
          (payload: Uint8Array) => {
            try {
              const text = new TextDecoder().decode(payload);
              const parsed = JSON.parse(text) as { role?: "user" | "assistant"; text?: string };
              emit({ type: "raw", payload: parsed });
              if (parsed.role && parsed.text) {
                emit({
                  type: "transcript.delta",
                  role: parsed.role,
                  text: parsed.text,
                  final: true,
                });
              }
            } catch {
              // non-JSON data — surface raw
              emit({ type: "raw", payload: payload });
            }
          },
        );

        await room.connect(wsUrl, token);
        await room.localParticipant.setMicrophoneEnabled(true);

        noAgentTimer = window.setTimeout(() => {
          emit({
            type: "error",
            message:
              "No remote participant joined within 5s. The LiveKit room is reachable, but you need a livekit-agents Python worker running with OpenAI Realtime to hear audio back.",
            recoverable: true,
          });
        }, 5000);
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown livekit error";
        emit({ type: "error", message, recoverable: false });
        emitConnection("failed");
        throw err;
      }
    },

    update(_partial: Partial<VoiceSessionConfig>): void {
      // No-op. Instructions are configured agent-side, not from the browser.
    },

    setMicMuted(muted: boolean): void {
      if (!room) return;
      room.localParticipant.setMicrophoneEnabled(!muted).catch(() => {});
    },

    async disconnect(): Promise<void> {
      if (noAgentTimer !== null) {
        window.clearTimeout(noAgentTimer);
        noAgentTimer = null;
      }
      try {
        await room?.disconnect();
      } catch {}
      room = null;
      options.audioElement.srcObject = null;
      emitConnection("closed");
    },

    on(handler: (e: VoiceEvent) => void): () => void {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}
