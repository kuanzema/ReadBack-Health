"use client";

import type {
  VoiceEvent,
  VoiceProvider,
  VoiceSessionConfig,
} from "./types";

interface AgentPhoneOptions {
  apiBaseUrl?: string;
}

/**
 * AgentPhone provider — STUB.
 *
 * AgentPhone has no documented browser SDK; audio happens on a real phone via
 * outbound PSTN. The browser side only observes (transcript stream) and controls
 * (start / end). To unstub, the Python backend in api/app/routers/calls.py needs
 * an SSE endpoint at /api/calls/{session_id}/transcript that streams updates
 * line-by-line. Once that's in place, replace the throw in connect() with the
 * implementation below.
 */
export function createAgentPhoneProvider(
  options: AgentPhoneOptions = {},
): VoiceProvider {
  const handlers = new Set<(e: VoiceEvent) => void>();
  const apiBase =
    options.apiBaseUrl ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

  function emit(event: VoiceEvent) {
    for (const h of handlers) h(event);
  }

  return {
    id: "agentphone",
    supportsTargets: ["phone"],

    async connect(cfg: VoiceSessionConfig): Promise<void> {
      void cfg;
      const msg =
        "AgentPhone provider is scaffold only. The Python backend needs an SSE transcript endpoint at /api/calls/{id}/transcript before this can connect. Until then, use OpenAI Realtime.";
      emit({ type: "error", message: msg, recoverable: false });
      throw new Error(msg);

      /* --- UNCOMMENT WHEN PYTHON SSE IS READY ---
      if (cfg.target.type !== "phone") {
        throw new Error("AgentPhone requires target.type === 'phone'");
      }
      emit({ type: "connection", state: "connecting" });

      const startRes = await fetch(`${apiBase}/api/calls/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_e164: cfg.target.e164,
          instructions: cfg.instructions,
          variables: cfg.variables,
          language: cfg.language,
        }),
      });
      if (!startRes.ok) {
        throw new Error(`start ${startRes.status}: ${await startRes.text()}`);
      }
      const { session_id } = (await startRes.json()) as { session_id: string };

      const es = new EventSource(`${apiBase}/api/calls/${session_id}/transcript`);
      es.onopen = () => emit({ type: "connection", state: "connected" });
      es.onmessage = (msgEv) => {
        try {
          const line = JSON.parse(msgEv.data) as {
            role: "user" | "assistant";
            text: string;
            final?: boolean;
          };
          emit({
            type: "transcript.delta",
            role: line.role,
            text: line.text,
            final: line.final ?? true,
          });
        } catch {
          // ignore non-JSON keepalives
        }
      };
      es.onerror = () =>
        emit({ type: "error", message: "transcript stream error", recoverable: true });
      --- */
      void apiBase;
    },

    update(_partial: Partial<VoiceSessionConfig>): void {
      // No-op. AgentPhone reads instructions at call start.
    },

    setMicMuted(_muted: boolean): void {
      // No-op. Audio is on the phone, not the browser.
    },

    async disconnect(): Promise<void> {
      // Live impl: POST /api/calls/{id}/end and close EventSource.
    },

    on(handler: (e: VoiceEvent) => void): () => void {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}
