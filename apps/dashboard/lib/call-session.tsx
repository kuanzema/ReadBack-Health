"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export type CallStatus = "idle" | "calling" | "in_progress" | "ended" | "complete" | "failed";

export interface CurrentUtterance {
  speaker: string;
  text: string;
  isPatient: boolean;
  index: number;
}

export interface CallSessionState {
  sessionId: string | null;
  status: CallStatus;
  patientId: string | null;
  startedAt: number | null;
  endedAt: number | null;
  simulated: boolean;
  error: string | null;
  currentUtterance: CurrentUtterance | null;
}

export type SaveMemoryStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; memoryId: string; summary: string }
  | { kind: "error"; message: string };

export interface CallSessionContextValue extends CallSessionState {
  saveStatus: SaveMemoryStatus;
  startCall(patientId: string, taskId?: string): Promise<void>;
  endCall(): Promise<void>;
  markComplete(): void;
  reset(): void;
  publishUtterance(turn: CurrentUtterance | null): void;
  saveCallMemory(onSaved?: () => void): Promise<void>;
}

const INITIAL: CallSessionState = {
  sessionId: null,
  status: "idle",
  patientId: null,
  startedAt: null,
  endedAt: null,
  simulated: false,
  error: null,
  currentUtterance: null,
};

const CallSessionContext = createContext<CallSessionContextValue | null>(null);

function isActiveStatus(s: CallStatus): boolean {
  return s === "calling" || s === "in_progress";
}

async function endSessionFireAndForget(sessionId: string): Promise<void> {
  try {
    await fetch(`${API_URL}/api/calls/${sessionId}/end`, { method: "POST" });
  } catch (e) {
    console.warn(`[call-session] end ${sessionId} failed:`, e);
  }
}

export function CallSessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CallSessionState>(INITIAL);
  const [saveStatus, setSaveStatus] = useState<SaveMemoryStatus>({ kind: "idle" });

  // Keep a ref to current state so action callbacks can stay stable (don't
  // recreate on every state change). This avoids cascading re-renders in every
  // CallSession consumer (QueueStatusBadge × 10 rows, LiveContext, etc.).
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const startCall = useCallback(async (patientId: string, taskId?: string) => {
    // If a previous call is still active (for *any* patient), end it cleanly
    // before starting the new one — otherwise we leak the backend session and
    // a live AgentPhone call keeps running unreferenced.
    const prev = stateRef.current;
    if (prev.sessionId && isActiveStatus(prev.status)) {
      await endSessionFireAndForget(prev.sessionId);
    }

    setSaveStatus({ kind: "idle" });
    setState({ ...INITIAL, status: "calling", patientId });
    try {
      const r = await fetch(`${API_URL}/api/calls/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId, taskId }),
      });
      if (!r.ok) throw new Error(`start failed HTTP ${r.status}`);
      const data = await r.json();
      // Backend returns status="calling" (or AgentPhone's normalized status);
      // we simulate a brief connect delay before flipping to in_progress so the
      // UI feels like a real handshake. Real AgentPhone signals will replace
      // this timer once the webhook receiver lands (care-nt3).
      setState({
        sessionId: data.id,
        patientId: data.patientId,
        status: "calling",
        simulated: data.simulated,
        startedAt: data.startedAt * 1000,
        endedAt: null,
        error: null,
        currentUtterance: null,
      });
      window.setTimeout(() => {
        setState((s) =>
          s.sessionId === data.id && s.status === "calling" ? { ...s, status: "in_progress" } : s,
        );
      }, 1400);
    } catch (e) {
      setState({
        ...INITIAL,
        status: "failed",
        patientId,
        error: e instanceof Error ? e.message : "unknown",
      });
    }
  }, []);

  const endCall = useCallback(async () => {
    const sid = stateRef.current.sessionId;
    if (!sid) return;
    // Optimistic UI; await the network so callers can rely on it for ordering.
    setState((s) => ({ ...s, status: "ended", endedAt: Date.now() }));
    await endSessionFireAndForget(sid);
  }, []);

  const markComplete = useCallback(() => {
    setState((s) => ({ ...s, status: "complete" }));
  }, []);

  const reset = useCallback(() => {
    setSaveStatus({ kind: "idle" });
    setState(INITIAL);
  }, []);

  const publishUtterance = useCallback((turn: CurrentUtterance | null) => {
    setState((s) =>
      s.currentUtterance?.index === turn?.index && s.currentUtterance?.text === turn?.text
        ? s
        : { ...s, currentUtterance: turn },
    );
  }, []);

  const saveCallMemory = useCallback(async (onSaved?: () => void) => {
    const sid = stateRef.current.sessionId;
    if (!sid) return;
    setSaveStatus({ kind: "saving" });
    try {
      const r = await fetch(`${API_URL}/api/calls/${sid}/save-memory`, { method: "POST" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as { memoryId: string; summary: string };
      setSaveStatus({ kind: "saved", memoryId: data.memoryId, summary: data.summary });
      onSaved?.();
    } catch (e) {
      setSaveStatus({
        kind: "error",
        message: e instanceof Error ? e.message : "save failed",
      });
    }
  }, []);

  const value = useMemo<CallSessionContextValue>(
    () => ({
      ...state,
      saveStatus,
      startCall,
      endCall,
      markComplete,
      reset,
      publishUtterance,
      saveCallMemory,
    }),
    [state, saveStatus, startCall, endCall, markComplete, reset, publishUtterance, saveCallMemory],
  );

  return <CallSessionContext.Provider value={value}>{children}</CallSessionContext.Provider>;
}

export function useCallSession(): CallSessionContextValue {
  const ctx = useContext(CallSessionContext);
  if (!ctx) throw new Error("useCallSession must be used inside <CallSessionProvider>");
  return ctx;
}
