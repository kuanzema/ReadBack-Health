"use client";

import type {
  VoiceEvent,
  VoiceProvider,
  VoiceSessionConfig,
} from "./types";

/**
 * Vapi provider — STUB.
 *
 * To unstub:
 *   1. Sign up at vapi.ai and copy your public key
 *   2. Set NEXT_PUBLIC_VAPI_PUBLIC_KEY in apps/dashboard/.env.local
 *   3. `npm i @vapi-ai/web` in apps/dashboard/
 *   4. Uncomment the import + connect() body below
 *   5. Delete the throw in connect()
 *
 * The event mapping below is the spec — when wired up, Vapi events translate
 * 1:1 to our VoiceEvent union, so the rest of the app needs no changes.
 */
export function createVapiProvider(): VoiceProvider {
  const handlers = new Set<(e: VoiceEvent) => void>();

  function emit(event: VoiceEvent) {
    for (const h of handlers) h(event);
  }

  return {
    id: "vapi",
    supportsTargets: ["browser", "phone"],

    async connect(cfg: VoiceSessionConfig): Promise<void> {
      void cfg;
      const msg =
        "Vapi provider not yet wired. Set NEXT_PUBLIC_VAPI_PUBLIC_KEY in apps/dashboard/.env.local, run `npm i @vapi-ai/web`, then uncomment lib/voice/providers/vapi.ts.";
      emit({ type: "error", message: msg, recoverable: false });
      throw new Error(msg);

      /* --- UNCOMMENT WHEN WIRING UP ---
      const publicKey = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
      if (!publicKey) throw new Error("NEXT_PUBLIC_VAPI_PUBLIC_KEY is not set");

      const VapiModule = await import("@vapi-ai/web");
      const Vapi = VapiModule.default;
      const vapi = new Vapi(publicKey);

      vapi.on("call-start", () => emit({ type: "connection", state: "connected" }));
      vapi.on("call-end", () => emit({ type: "connection", state: "closed" }));
      vapi.on("volume-level", (v: number) =>
        emit({ type: "audio_level", role: "user", rms: v }),
      );
      vapi.on("message", (m: { type: string; role?: "user" | "assistant"; transcript?: string; transcriptType?: string }) => {
        emit({ type: "raw", payload: m });
        if (m.type === "transcript" && m.role && typeof m.transcript === "string") {
          emit({
            type: "transcript.delta",
            role: m.role,
            text: m.transcript,
            final: m.transcriptType === "final",
          });
        }
      });
      vapi.on("error", (e: Error) =>
        emit({ type: "error", message: e.message, recoverable: false }),
      );

      emit({ type: "connection", state: "connecting" });
      await vapi.start(
        {
          model: {
            provider: "openai",
            model: "gpt-4o-realtime",
            messages: [{ role: "system", content: cfg.instructions }],
          },
          voice: { provider: "openai", voiceId: cfg.voice ?? "alloy" },
        },
        { variableValues: cfg.variables, recordingEnabled: false },
      );
      --- */
    },

    update(_partial: Partial<VoiceSessionConfig>): void {
      // No-op for the stub. Live impl would call vapi.send({ type: "add-message", ... }).
    },

    setMicMuted(_muted: boolean): void {
      // Live impl: vapi.setMuted(_muted);
    },

    async disconnect(): Promise<void> {
      // Live impl: vapi.stop();
    },

    on(handler: (e: VoiceEvent) => void): () => void {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
  };
}
