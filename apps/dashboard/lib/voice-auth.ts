import "server-only";

import { NextResponse, type NextRequest } from "next/server";

/**
 * Lightweight bearer-token check for the agent-facing voice tool routes.
 * AgentPhone is configured to send `x-readback-tool-token: <token>` on every
 * tool call. If READBACK_TOOL_TOKEN is unset, we allow the call through (dev
 * convenience) but log a warning so production deploys notice.
 */
export function verifyVoiceToolToken(req: NextRequest): NextResponse | null {
  const expected = process.env.READBACK_TOOL_TOKEN;
  if (!expected) {
    console.warn(
      "[voice-auth] READBACK_TOOL_TOKEN is unset — accepting all voice tool calls. Set this env var before exposing /api/voice/* publicly.",
    );
    return null;
  }
  const got = req.headers.get("x-readback-tool-token");
  if (got !== expected) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return null;
}
