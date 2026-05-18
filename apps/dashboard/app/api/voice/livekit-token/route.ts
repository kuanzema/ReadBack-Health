import { NextResponse, type NextRequest } from "next/server";

export async function POST(_request: NextRequest) {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const wsUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !wsUrl) {
    return NextResponse.json(
      {
        error: "missing_config",
        message:
          "LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET must be set in apps/dashboard/.env.local",
      },
      { status: 500 },
    );
  }

  let AccessToken: typeof import("livekit-server-sdk").AccessToken;
  try {
    ({ AccessToken } = await import("livekit-server-sdk"));
  } catch (err) {
    return NextResponse.json(
      {
        error: "missing_dependency",
        message:
          "livekit-server-sdk is not installed. Run `npm i livekit-server-sdk` in apps/dashboard/. " +
          (err instanceof Error ? err.message : ""),
      },
      { status: 500 },
    );
  }

  const room = `debug-${Math.random().toString(36).slice(2, 10)}`;
  const identity = `debug-${Math.random().toString(36).slice(2, 10)}`;

  try {
    const at = new AccessToken(apiKey, apiSecret, { identity, ttl: "10m" });
    at.addGrant({
      room,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    const token = await at.toJwt();

    return NextResponse.json(
      { token, wsUrl, room },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "token_failed",
        message: err instanceof Error ? err.message : "unknown",
      },
      { status: 500 },
    );
  }
}
