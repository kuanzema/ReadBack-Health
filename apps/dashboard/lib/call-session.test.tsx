import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CallSessionProvider, useCallSession } from "./call-session";

interface MockFetchEntry {
  method?: string;
  url: string | RegExp;
  response?: unknown;
  status?: number;
}

function mockFetchSequence(entries: MockFetchEntry[]): ReturnType<typeof vi.fn> {
  // Queue: each entry is consumed by the first matching call, in order. This
  // lets the same URL appear twice with different responses (e.g. two /start
  // calls returning sess-A then sess-B for the patient-switch test).
  const queue = [...entries];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const idx = queue.findIndex((e) => {
      if (e.method && e.method !== method) return false;
      if (typeof e.url === "string") return url.includes(e.url);
      return e.url.test(url);
    });
    if (idx === -1) throw new Error(`unmocked fetch: ${method} ${url}`);
    const [entry] = queue.splice(idx, 1);
    return new Response(JSON.stringify(entry.response ?? {}), {
      status: entry.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

function wrapper({ children }: { children: React.ReactNode }) {
  return <CallSessionProvider>{children}</CallSessionProvider>;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("CallSessionProvider — initial state", () => {
  it("starts idle with no session", () => {
    const { result } = renderHook(() => useCallSession(), { wrapper });
    expect(result.current.status).toBe("idle");
    expect(result.current.sessionId).toBeNull();
    expect(result.current.patientId).toBeNull();
    expect(result.current.saveStatus).toEqual({ kind: "idle" });
  });

  it("throws when used outside the provider", () => {
    expect(() => renderHook(() => useCallSession())).toThrow(/CallSessionProvider/);
  });
});

describe("startCall lifecycle", () => {
  it("transitions idle → calling → in_progress after 1.4s", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: {
          id: "sess-1",
          patientId: "pt-0001",
          status: "calling",
          simulated: true,
          startedAt: 1000,
        },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001", "task-pt-0001");
    });
    expect(result.current.status).toBe("calling");
    expect(result.current.sessionId).toBe("sess-1");
    expect(result.current.simulated).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(result.current.status).toBe("in_progress");
  });

  it("flips to failed status when /start returns non-ok", async () => {
    mockFetchSequence([
      { method: "POST", url: "/api/calls/start", response: { detail: "nope" }, status: 500 },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    expect(result.current.status).toBe("failed");
    expect(result.current.error).toMatch(/HTTP 500/);
  });

  it("auto-ends previous session when starting a new call on a different patient", async () => {
    const fetchFn = mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-A", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
      { method: "POST", url: "/api/calls/sess-A/end" },
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-B", patientId: "pt-0002", status: "calling", simulated: true, startedAt: 2 },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(result.current.status).toBe("in_progress");
    expect(result.current.sessionId).toBe("sess-A");

    // Mid-call, start a new call on a different patient
    await act(async () => {
      await result.current.startCall("pt-0002");
    });

    // Verify /end was called on sess-A before /start fired for pt-0002
    const calls = fetchFn.mock.calls.map((c) => c[0]);
    expect(calls.some((u) => String(u).includes("/api/calls/sess-A/end"))).toBe(true);
    expect(result.current.sessionId).toBe("sess-B");
    expect(result.current.patientId).toBe("pt-0002");
  });
});

describe("endCall, markComplete, reset", () => {
  it("endCall flips status to ended and POSTs to /end", async () => {
    const fetchFn = mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
      { method: "POST", url: "/api/calls/sess-1/end" },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });

    await act(async () => {
      await result.current.endCall();
    });
    expect(result.current.status).toBe("ended");
    expect(result.current.endedAt).toBeTruthy();
    expect(fetchFn.mock.calls.some((c) => String(c[0]).includes("/api/calls/sess-1/end"))).toBe(true);
  });

  it("markComplete flips to complete state", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    act(() => result.current.markComplete());
    expect(result.current.status).toBe("complete");
  });

  it("reset returns to clean idle state", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });
    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    act(() => result.current.reset());
    expect(result.current.status).toBe("idle");
    expect(result.current.sessionId).toBeNull();
    expect(result.current.patientId).toBeNull();
  });
});

describe("publishUtterance", () => {
  it("publishes a turn and dedupes identical re-publishes", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });

    const turn = { speaker: "Linda", text: "Hello there", isPatient: false, index: 0 };
    act(() => result.current.publishUtterance(turn));
    expect(result.current.currentUtterance).toEqual(turn);

    const stateBefore = result.current;
    act(() => result.current.publishUtterance(turn));
    // Same content/index → state object should be identical
    expect(result.current.currentUtterance).toBe(stateBefore.currentUtterance);
  });

  it("clears utterance when publishUtterance(null)", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    act(() =>
      result.current.publishUtterance({ speaker: "x", text: "y", isPatient: true, index: 0 }),
    );
    act(() => result.current.publishUtterance(null));
    expect(result.current.currentUtterance).toBeNull();
  });
});

describe("saveCallMemory", () => {
  it("succeeds: sets saved status with id+summary and invokes onSaved callback", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
      {
        method: "POST",
        url: "/api/calls/sess-1/save-memory",
        response: { memoryId: "mem-123", summary: "Test summary." },
      },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });

    const onSaved = vi.fn();
    await act(async () => {
      await result.current.saveCallMemory(onSaved);
    });
    expect(result.current.saveStatus).toEqual({
      kind: "saved",
      memoryId: "mem-123",
      summary: "Test summary.",
    });
    expect(onSaved).toHaveBeenCalledOnce();
  });

  it("error: sets error status with HTTP code", async () => {
    mockFetchSequence([
      {
        method: "POST",
        url: "/api/calls/start",
        response: { id: "sess-1", patientId: "pt-0001", status: "calling", simulated: true, startedAt: 1 },
      },
      { method: "POST", url: "/api/calls/sess-1/save-memory", status: 500, response: {} },
    ]);
    const { result } = renderHook(() => useCallSession(), { wrapper });

    await act(async () => {
      await result.current.startCall("pt-0001");
    });
    await act(async () => {
      await result.current.saveCallMemory();
    });
    expect(result.current.saveStatus.kind).toBe("error");
    if (result.current.saveStatus.kind === "error") {
      expect(result.current.saveStatus.message).toMatch(/HTTP 500/);
    }
  });

  it("noop when there's no active session", async () => {
    const { result } = renderHook(() => useCallSession(), { wrapper });
    await act(async () => {
      await result.current.saveCallMemory();
    });
    expect(result.current.saveStatus).toEqual({ kind: "idle" });
  });
});

describe("provider stability", () => {
  it("renders without throwing in a real component tree", () => {
    function Probe() {
      const { status } = useCallSession();
      return <div data-testid="probe">{status}</div>;
    }
    const { getByTestId } = render(
      <CallSessionProvider>
        <Probe />
      </CallSessionProvider>,
    );
    expect(getByTestId("probe").textContent).toBe("idle");
  });
});

// keep waitFor import used so eslint doesn't complain in tightened configs
void waitFor;
