import { NextResponse, type NextRequest } from "next/server";

interface RequestBody {
  model?: string;
  voice?: string;
}

// GA model id. OpenAI's "GPT Realtime 2" marketing maps to this API model id.
const DEFAULT_MODEL = "gpt-realtime";
const DEFAULT_VOICE = "marin";

// GA endpoint for minting ephemeral client secrets. The deprecated Beta path
// was POST /v1/realtime/sessions; the GA path is POST /v1/realtime/client_secrets
// with a `{ session: { type: "realtime", ... } }` body.
const CLIENT_SECRETS_URL = "https://api.openai.com/v1/realtime/client_secrets";

interface OpenAIClientSecretResponse {
  value?: string;
  expires_at?: number;
  session?: { model?: string };
  error?: { message?: string };
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "missing_key", message: "OPENAI_API_KEY is not set on the server" },
      { status: 500 },
    );
  }

  let body: RequestBody = {};
  try {
    const raw = await request.text();
    if (raw) body = JSON.parse(raw) as RequestBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const model = body.model ?? process.env.OPENAI_REALTIME_MODEL ?? DEFAULT_MODEL;
  const voice = body.voice ?? process.env.OPENAI_REALTIME_VOICE ?? DEFAULT_VOICE;

  try {
    const upstream = await fetch(CLIENT_SECRETS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        session: {
          type: "realtime",
          model,
          audio: { output: { voice } },
        },
      }),
    });

    const text = await upstream.text();
    if (!upstream.ok) {
      return NextResponse.json(
        {
          error: "upstream_error",
          status: upstream.status,
          message: text,
        },
        { status: upstream.status },
      );
    }

    const parsed = JSON.parse(text) as OpenAIClientSecretResponse;
    if (!parsed.value) {
      return NextResponse.json(
        {
          error: "no_client_secret",
          message: "OpenAI response missing client_secret value",
        },
        { status: 502 },
      );
    }

    // Normalise to the shape the browser provider expects.
    return NextResponse.json(
      {
        client_secret: { value: parsed.value, expires_at: parsed.expires_at },
        model: parsed.session?.model ?? model,
        voice,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: "fetch_failed",
        message: err instanceof Error ? err.message : "unknown",
      },
      { status: 502 },
    );
  }
}
