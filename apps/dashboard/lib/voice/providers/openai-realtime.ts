"use client";

import type {
  ConnectionState,
  VoiceEvent,
  VoiceProvider,
  VoiceSessionConfig,
} from "./types";

interface OpenAIRealtimeOptions {
  tokenEndpoint?: string;
  audioElement: HTMLAudioElement;
}

// Tools the agent may call during /debug/voice sessions. The schemas mirror
// the canonical Aria tools at apps/call-agent/src/system-prompt.ts but only
// expose the ones that make sense in a browser demo (lookup, create_patient,
// schedule_appointment). transfer_call is omitted — there's no PSTN bridge
// in this debug path. Execution happens via /api/voice/debug-tool-call which
// proxies to the existing /api/voice/* routes with the READBACK_TOOL_TOKEN
// attached server-side.
const DEBUG_TOOLS: Array<Record<string, unknown>> = [
  {
    type: "function",
    name: "lookup_patient",
    description:
      "Look up an existing patient by first + last name. Call this immediately after the caller gives their name. Returns { match, patient? }.",
    parameters: {
      type: "object",
      properties: {
        first_name: { type: "string", description: "Caller's first name as heard." },
        last_name: { type: "string", description: "Caller's last name as heard." },
        dob: {
          type: "string",
          description:
            "Optional date of birth, YYYY-MM-DD, used to disambiguate common names.",
        },
      },
      required: ["first_name", "last_name"],
    },
  },
  {
    type: "function",
    name: "create_patient",
    description:
      "Register a brand-new patient after lookup_patient returns match:false. Returns the new patient row. Must be called before scheduling for new callers.",
    parameters: {
      type: "object",
      properties: {
        first_name: { type: "string" },
        last_name: { type: "string" },
        dob: {
          type: "string",
          description:
            "Date of birth, YYYY-MM-DD. Pass '1900-01-01' if caller refuses to provide it.",
        },
        reason: {
          type: "string",
          description: "One-sentence reason for the visit, in the caller's own words.",
        },
        language: {
          type: "string",
          description:
            "ISO language code if not English. Examples: 'en', 'es', 'zh'. Defaults to 'English' if omitted.",
        },
      },
      required: ["first_name", "last_name", "dob", "reason"],
    },
  },
  {
    type: "function",
    name: "schedule_appointment",
    description:
      "Either lists next available slots (when list_only:true or no slot_id) or books a specific slot for a patient. Always list slots first, read options aloud, get caller's pick, then book.",
    parameters: {
      type: "object",
      properties: {
        list_only: {
          type: "boolean",
          description: "Set true to fetch the next 3 available slots without booking.",
        },
        patient_id: {
          type: "string",
          description:
            "Patient id returned by lookup_patient or create_patient. Required when booking.",
        },
        slot_id: {
          type: "string",
          description: "Slot id returned from a prior list_only call. Required when booking.",
        },
        reason: { type: "string", description: "One-sentence reason for the visit." },
      },
    },
  },
];

interface EphemeralTokenResponse {
  client_secret: { value: string; expires_at?: number };
  model: string;
  voice?: string;
}

type ConnectionPhase = "idle" | "connecting" | "connected" | "closing" | "closed";

export function createOpenAIRealtimeProvider(
  options: OpenAIRealtimeOptions,
): VoiceProvider {
  const handlers = new Set<(e: VoiceEvent) => void>();
  let pc: RTCPeerConnection | null = null;
  let dc: RTCDataChannel | null = null;
  let micStream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let userAnalyser: AnalyserNode | null = null;
  let assistantAnalyser: AnalyserNode | null = null;
  let levelTimer: number | null = null;
  let phase: ConnectionPhase = "idle";
  let currentConfig: VoiceSessionConfig | null = null;

  const tokenEndpoint = options.tokenEndpoint ?? "/api/voice/realtime-session";

  function emit(event: VoiceEvent) {
    for (const h of handlers) {
      try {
        h(event);
      } catch (err) {
        console.error("[openai-realtime] handler threw", err);
      }
    }
  }

  function emitConnection(state: ConnectionState) {
    emit({ type: "connection", state });
  }

  function startLevelSampling() {
    if (levelTimer !== null) return;
    const buf = new Uint8Array(1024);
    const sample = () => {
      if (userAnalyser) {
        userAnalyser.getByteTimeDomainData(buf);
        emit({ type: "audio_level", role: "user", rms: rmsFromBytes(buf) });
      }
      if (assistantAnalyser) {
        assistantAnalyser.getByteTimeDomainData(buf);
        emit({ type: "audio_level", role: "assistant", rms: rmsFromBytes(buf) });
      }
    };
    levelTimer = window.setInterval(sample, 100);
  }

  function stopLevelSampling() {
    if (levelTimer !== null) {
      window.clearInterval(levelTimer);
      levelTimer = null;
    }
  }

  function rmsFromBytes(buf: Uint8Array): number {
    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sumSq += v * v;
    }
    return Math.sqrt(sumSq / buf.length);
  }

  async function fetchEphemeralToken(): Promise<EphemeralTokenResponse> {
    const res = await fetch(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => `HTTP ${res.status}`);
      throw new Error(`token endpoint ${res.status}: ${text}`);
    }
    return (await res.json()) as EphemeralTokenResponse;
  }

  // Active function-call accumulators, keyed by OpenAI's call_id. We
  // accumulate streamed argument deltas until `function_call_arguments.done`
  // then execute the tool via the dashboard proxy.
  const pendingCalls = new Map<string, { name: string; args: string }>();

  function handleServerEvent(raw: MessageEvent<string>) {
    let parsed: { type?: string; [k: string]: unknown };
    try {
      parsed = JSON.parse(raw.data);
    } catch {
      return;
    }
    emit({ type: "raw", payload: parsed });

    const type = parsed.type;
    if (type === "response.audio_transcript.delta") {
      emit({
        type: "transcript.delta",
        role: "assistant",
        text: String(parsed.delta ?? ""),
        final: false,
      });
    } else if (type === "response.audio_transcript.done") {
      emit({
        type: "transcript.delta",
        role: "assistant",
        text: String(parsed.transcript ?? ""),
        final: true,
      });
    } else if (type === "conversation.item.input_audio_transcription.completed") {
      emit({
        type: "transcript.delta",
        role: "user",
        text: String(parsed.transcript ?? ""),
        final: true,
      });
    } else if (type === "conversation.item.input_audio_transcription.delta") {
      emit({
        type: "transcript.delta",
        role: "user",
        text: String(parsed.delta ?? ""),
        final: false,
      });
    } else if (type === "response.output_item.added") {
      // A new output item — could be a function_call. Register it so we
      // can collect argument deltas under its call_id.
      const item = parsed.item as
        | { type?: string; call_id?: string; name?: string }
        | undefined;
      if (item?.type === "function_call" && item.call_id && item.name) {
        pendingCalls.set(item.call_id, { name: item.name, args: "" });
      }
    } else if (type === "response.function_call_arguments.delta") {
      const callId = String(parsed.call_id ?? "");
      const delta = String(parsed.delta ?? "");
      const pending = pendingCalls.get(callId);
      if (pending) pending.args += delta;
    } else if (type === "response.function_call_arguments.done") {
      const callId = String(parsed.call_id ?? "");
      const finalArgs = String(parsed.arguments ?? "");
      const pending = pendingCalls.get(callId);
      const name = pending?.name ?? String(parsed.name ?? "");
      pendingCalls.delete(callId);
      if (callId && name) {
        void executeTool(callId, name, finalArgs);
      }
    } else if (type === "error") {
      const err = parsed.error as { message?: string } | undefined;
      emit({
        type: "error",
        message: err?.message ?? "openai realtime error",
        recoverable: true,
      });
    }
  }

  async function executeTool(
    callId: string,
    name: string,
    argsJson: string,
  ): Promise<void> {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(argsJson || "{}") as Record<string, unknown>;
    } catch {
      // model occasionally streams partial/invalid JSON — proceed empty
    }
    emit({
      type: "raw",
      payload: { _tool_call: name, _call_id: callId, _args: parsedArgs },
    });

    let result: unknown;
    try {
      const res = await fetch("/api/voice/debug-tool-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ tool: name, args: parsedArgs }),
      });
      result = await res.json();
    } catch (err) {
      result = {
        error: "tool_call_failed",
        message: err instanceof Error ? err.message : "unknown",
      };
    }

    emit({
      type: "raw",
      payload: { _tool_result: name, _call_id: callId, _result: result },
    });

    if (dc && dc.readyState === "open") {
      // Send the tool output back as a conversation item, then ask the model
      // to continue generating (response.create). This is the GA shape — the
      // Beta API used a slightly different envelope.
      dc.send(
        JSON.stringify({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: callId,
            output: JSON.stringify(result),
          },
        }),
      );
      dc.send(JSON.stringify({ type: "response.create" }));
    }
  }

  function sendSessionUpdate(cfg: VoiceSessionConfig) {
    if (!dc || dc.readyState !== "open") return;
    // GA Realtime session schema:
    //   session.type is required ("realtime")
    //   audio config moved under `audio.input` / `audio.output`
    //   - input_audio_transcription -> audio.input.transcription
    //   - turn_detection             -> audio.input.turn_detection
    //   - voice                      -> audio.output.voice
    //
    // Anti-hallucination stack for laptop mics:
    //   1. semantic_vad with eagerness:"low" — model decides when speech
    //      actually ended instead of energy-based threshold. Much better at
    //      ignoring laptop fan, HVAC, keyboard noise. Was the biggest fix for
    //      hallucinated phrases like "Tervetuloa", "بسم الله", "Singapore."
    //      leaking from Whisper's training prior.
    //   2. noise_reduction: { type: "near_field" } — built-in audio cleanup
    //      tuned for close-mic (laptop) input. Use "far_field" for room mics.
    //   3. gpt-4o-transcribe stays as the transcription model. The newer
    //      gpt-realtime-whisper is also worth trying if hallucinations persist.
    const session: Record<string, unknown> = {
      type: "realtime",
      instructions: cfg.instructions,
      audio: {
        input: {
          transcription: { model: "gpt-4o-transcribe" },
          noise_reduction: { type: "near_field" },
          turn_detection: cfg.turnDetection ?? {
            type: "semantic_vad",
            eagerness: "low",
            create_response: true,
            // interrupt_response was the cause of the agent getting cut off
            // mid-sentence. Every background-noise spike that crossed VAD
            // counted as "user is interrupting" and silenced the assistant.
            // For demos in non-quiet rooms, false is the safer default. Flip
            // to true once you're on a headset or in a quiet space.
            interrupt_response: false,
          },
        },
        output: cfg.voice ? { voice: cfg.voice } : {},
      },
      tools: DEBUG_TOOLS,
      tool_choice: "auto",
    };
    dc.send(
      JSON.stringify({
        type: "session.update",
        session,
      }),
    );
  }

  async function connect(cfg: VoiceSessionConfig): Promise<void> {
    if (phase !== "idle" && phase !== "closed") {
      throw new Error(`already ${phase}`);
    }
    phase = "connecting";
    currentConfig = cfg;
    emitConnection("connecting");

    try {
      const token = await fetchEphemeralToken();
      if (!token.client_secret?.value) {
        throw new Error("ephemeral token missing client_secret.value");
      }

      pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });

      pc.onconnectionstatechange = () => {
        const st = pc?.connectionState;
        if (st === "connected") {
          phase = "connected";
          emitConnection("connected");
        } else if (st === "failed") {
          emitConnection("failed");
        } else if (st === "closed") {
          emitConnection("closed");
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc) emit({ type: "ice", state: pc.iceConnectionState });
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        options.audioElement.srcObject = stream;
        options.audioElement.play().catch(() => {
          /* autoplay rejection is fine; play() is called again on user gesture */
        });
        try {
          if (!audioCtx) audioCtx = new AudioContext();
          const src = audioCtx.createMediaStreamSource(stream);
          assistantAnalyser = audioCtx.createAnalyser();
          assistantAnalyser.fftSize = 2048;
          src.connect(assistantAnalyser);
        } catch (err) {
          console.warn("[openai-realtime] assistant analyser failed", err);
        }
      };

      // CRITICAL: createDataChannel must be called BEFORE createOffer so the
      // SDP includes an m=application line. Otherwise dc.onopen never fires.
      dc = pc.createDataChannel("oai-events");
      dc.onmessage = handleServerEvent;
      dc.onopen = () => {
        if (currentConfig) sendSessionUpdate(currentConfig);
      };
      dc.onerror = () => {
        emit({
          type: "error",
          message: "data channel error",
          recoverable: false,
        });
      };

      try {
        // Aggressive browser-side audio cleanup BEFORE the WebRTC transport.
        // - echoCancellation: stops the speakers feeding back into the mic
        // - noiseSuppression: standard background-noise filter
        // - autoGainControl: keeps your level consistent even if you move
        // - voiceIsolation: Chrome's ML-based voice/noise separator (newer,
        //   ignored on browsers that don't support it — `as any` to keep TS quiet)
        // - sampleRate 24000: matches what the Realtime API expects, avoids
        //   an extra resampling stage that can introduce artifacts
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            sampleRate: 24000,
            channelCount: 1,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            ...({ voiceIsolation: true } as any),
          },
        });
      } catch (mediaErr) {
        const name = mediaErr instanceof Error ? mediaErr.name : "";
        const inIframe =
          typeof window !== "undefined" && window.self !== window.top;
        let message: string;
        if (name === "NotAllowedError") {
          message = inIframe
            ? "Microphone blocked. The Claude Preview iframe doesn't allow mic access — open http://localhost:53082/debug/voice directly in a new browser tab and allow the mic prompt."
            : "Microphone permission denied. Click the lock/info icon in your browser's address bar, set Microphone to Allow, then reload and try again.";
        } else if (name === "NotFoundError") {
          message = "No microphone detected. Plug one in (or enable a virtual mic) and reload.";
        } else if (name === "NotReadableError") {
          message = "Microphone is in use by another app (Zoom, Meet, OBS, etc.). Close it and try again.";
        } else if (name === "SecurityError") {
          message = "getUserMedia blocked. Serve over HTTPS or localhost (not an IP).";
        } else {
          message = `Microphone error: ${mediaErr instanceof Error ? mediaErr.message : "unknown"}`;
        }
        throw new Error(message);
      }
      for (const track of micStream.getTracks()) {
        pc.addTrack(track, micStream);
      }

      try {
        if (!audioCtx) audioCtx = new AudioContext();
        const src = audioCtx.createMediaStreamSource(micStream);
        userAnalyser = audioCtx.createAnalyser();
        userAnalyser.fftSize = 2048;
        src.connect(userAnalyser);
      } catch (err) {
        console.warn("[openai-realtime] user analyser failed", err);
      }

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      // GA endpoint: POST /v1/realtime/calls. The deprecated Beta path was
      // POST /v1/realtime?model=X. Model is now set via the client_secret
      // session config (server-side), not the query string.
      const sdpRes = await fetch(
        `https://api.openai.com/v1/realtime/calls?model=${encodeURIComponent(token.model)}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token.client_secret.value}`,
            "Content-Type": "application/sdp",
          },
          body: offer.sdp,
        },
      );
      if (!sdpRes.ok) {
        const text = await sdpRes.text().catch(() => `HTTP ${sdpRes.status}`);
        throw new Error(`realtime SDP exchange ${sdpRes.status}: ${text}`);
      }
      const answerSdp = await sdpRes.text();
      await pc.setRemoteDescription({ type: "answer", sdp: answerSdp });

      startLevelSampling();
    } catch (err) {
      phase = "idle";
      const message = err instanceof Error ? err.message : "unknown connect error";
      emit({ type: "error", message, recoverable: false });
      emitConnection("failed");
      await disconnect().catch(() => {});
      throw err;
    }
  }

  function update(partial: Partial<VoiceSessionConfig>): void {
    if (!currentConfig) return;
    currentConfig = { ...currentConfig, ...partial };
    sendSessionUpdate(currentConfig);
  }

  function setMicMuted(muted: boolean): void {
    if (!micStream) return;
    for (const track of micStream.getAudioTracks()) {
      track.enabled = !muted;
    }
  }

  async function disconnect(): Promise<void> {
    if (phase === "closing" || phase === "closed") return;
    phase = "closing";
    stopLevelSampling();

    try {
      dc?.close();
    } catch {}
    try {
      pc?.getSenders().forEach((s) => s.track?.stop());
    } catch {}
    try {
      micStream?.getTracks().forEach((t) => t.stop());
    } catch {}
    try {
      pc?.close();
    } catch {}
    try {
      await audioCtx?.close();
    } catch {}

    pc = null;
    dc = null;
    micStream = null;
    audioCtx = null;
    userAnalyser = null;
    assistantAnalyser = null;
    options.audioElement.srcObject = null;
    phase = "closed";
    emitConnection("closed");
  }

  function on(handler: (e: VoiceEvent) => void): () => void {
    handlers.add(handler);
    return () => handlers.delete(handler);
  }

  return {
    id: "openai-realtime",
    supportsTargets: ["browser"],
    connect,
    update,
    setMicMuted,
    disconnect,
    on,
  };
}
