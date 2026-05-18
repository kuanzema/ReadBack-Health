import { NextResponse, type NextRequest } from "next/server";

/**
 * Server-side proxy used by /debug/voice. The browser (which is talking
 * directly to OpenAI Realtime over WebRTC) can't safely hold the
 * READBACK_TOOL_TOKEN that protects /api/voice/* routes, so we route every
 * tool call through here. This route attaches the env token, calls the
 * existing /api/voice/<tool> route on the same origin, and returns the
 * upstream response. Same-origin from the dashboard, no token required
 * from the browser side.
 */

const ROUTE_MAP: Record<string, string> = {
  lookup_patient: "/api/voice/lookup-patient",
  create_patient: "/api/voice/create-patient",
  schedule_appointment: "/api/voice/schedule-appointment",
  transfer_call: "/api/voice/transfer-call",
};

interface ProxyBody {
  tool?: string;
  args?: Record<string, unknown>;
}

export async function POST(request: NextRequest) {
  let body: ProxyBody;
  try {
    body = (await request.json()) as ProxyBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const tool = (body.tool ?? "").trim();
  const path = ROUTE_MAP[tool];
  if (!path) {
    return NextResponse.json(
      { error: "unknown_tool", tool, allowed: Object.keys(ROUTE_MAP) },
      { status: 400 },
    );
  }

  const origin = request.nextUrl.origin;
  const token = process.env.READBACK_TOOL_TOKEN;

  try {
    const upstream = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "x-readback-tool-token": token } : {}),
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify(body.args ?? {}),
    });

    const text = await upstream.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // upstream returned non-JSON; keep as text
    }

    return NextResponse.json(
      { status: upstream.status, ok: upstream.ok, result: parsed },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "proxy_failed",
        message: err instanceof Error ? err.message : "unknown",
      },
      { status: 502 },
    );
  }
}
