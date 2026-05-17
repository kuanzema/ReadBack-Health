import { createHmac, timingSafeEqual } from "node:crypto";

export type AgentPhoneWebhookHandlerOptions = {
  secret?: string;
  processedWebhookIds?: Set<string>;
  now?: () => Date;
};

export type AgentPhoneWebhookAck = {
  ok: true;
  duplicate: boolean;
  event?: string;
  channel?: string;
};

export async function handleAgentPhoneWebhookRequest(
  request: Request,
  options: AgentPhoneWebhookHandlerOptions = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "method_not_allowed", message: "Use POST /webhooks/agentphone" },
      405,
    );
  }

  const rawBody = await request.text();
  if (options.secret) {
    const verified = verifyAgentPhoneWebhookSignature({
      rawBody,
      signature: request.headers.get("x-webhook-signature"),
      timestamp: request.headers.get("x-webhook-timestamp"),
      secret: options.secret,
      now: options.now,
    });

    if (!verified) {
      return jsonResponse(
        { error: "invalid_signature", message: "Invalid webhook signature" },
        401,
      );
    }
  }

  let payload: unknown;
  try {
    payload = rawBody ? JSON.parse(rawBody) : {};
  } catch {
    return jsonResponse(
      { error: "invalid_json", message: "Webhook body must be valid JSON" },
      400,
    );
  }

  const webhookId = request.headers.get("x-webhook-id");
  if (webhookId && options.processedWebhookIds?.has(webhookId)) {
    return jsonResponse(
      webhookAck(payload, {
        duplicate: true,
      }),
      200,
    );
  }

  if (webhookId) {
    options.processedWebhookIds?.add(webhookId);
  }

  return jsonResponse(webhookAck(payload, { duplicate: false }), 200);
}

export function verifyAgentPhoneWebhookSignature(input: {
  rawBody: string;
  signature: string | null;
  timestamp: string | null;
  secret: string;
  now?: () => Date;
}): boolean {
  if (!input.signature || !input.timestamp) {
    return false;
  }

  const timestampSeconds = Number(input.timestamp);
  if (!Number.isFinite(timestampSeconds)) {
    return false;
  }

  const nowSeconds = Math.floor((input.now?.() ?? new Date()).getTime() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > 300) {
    return false;
  }

  const expected = `sha256=${createHmac("sha256", input.secret)
    .update(`${input.timestamp}.${input.rawBody}`)
    .digest("hex")}`;

  return safeEqual(input.signature, expected);
}

function webhookAck(
  payload: unknown,
  options: { duplicate: boolean },
): AgentPhoneWebhookAck {
  const record =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)
      : {};

  return {
    ok: true,
    duplicate: options.duplicate,
    event: typeof record.event === "string" ? record.event : undefined,
    channel: typeof record.channel === "string" ? record.channel : undefined,
  };
}

function safeEqual(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);
  return aBuffer.length === bBuffer.length && timingSafeEqual(aBuffer, bBuffer);
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
