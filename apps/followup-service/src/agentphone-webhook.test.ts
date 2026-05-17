import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  handleAgentPhoneWebhookRequest,
  verifyAgentPhoneWebhookSignature,
} from "./agentphone-webhook";

const fixedNow = () => new Date("2026-05-17T12:00:00.000Z");
const fixedTimestamp = "1779019200";

describe("AgentPhone webhook handling", () => {
  it("acknowledges inbound SMS events", async () => {
    const payload = {
      event: "agent.message",
      channel: "sms",
      timestamp: "2026-05-17T12:00:00Z",
      agentId: "agt_123",
      data: {
        conversationId: "conv_123",
        numberId: "num_123",
        from: "+13127098123",
        to: "+16185646108",
        message: "yes",
        direction: "inbound",
        receivedAt: "2026-05-17T12:00:00Z",
      },
    };

    const response = await handleAgentPhoneWebhookRequest(
      signedRequest(payload, {
        secret: "whsec_test",
        webhookId: "whmsg_1",
      }),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        now: fixedNow,
      },
    );

    await expect(response.json()).resolves.toEqual({
      ok: true,
      duplicate: false,
      event: "agent.message",
      channel: "sms",
    });
    expect(response.status).toBe(200);
  });

  it("dedupes repeated webhook ids", async () => {
    const processedWebhookIds = new Set<string>();
    const payload = { event: "agent.message", channel: "sms" };

    const first = await handleAgentPhoneWebhookRequest(
      signedRequest(payload, {
        secret: "whsec_test",
        webhookId: "whmsg_duplicate",
      }),
      { secret: "whsec_test", processedWebhookIds, now: fixedNow },
    );
    const second = await handleAgentPhoneWebhookRequest(
      signedRequest(payload, {
        secret: "whsec_test",
        webhookId: "whmsg_duplicate",
      }),
      { secret: "whsec_test", processedWebhookIds, now: fixedNow },
    );

    expect(first.status).toBe(200);
    await expect(second.json()).resolves.toMatchObject({ duplicate: true });
  });

  it("rejects invalid signatures when a secret is configured", async () => {
    const response = await handleAgentPhoneWebhookRequest(
      new Request("https://followup.local/webhooks/agentphone", {
        method: "POST",
        headers: {
          "X-Webhook-Signature": "sha256=bad",
          "X-Webhook-Timestamp": fixedTimestamp,
        },
        body: JSON.stringify({ event: "agent.message", channel: "sms" }),
      }),
      { secret: "whsec_test", now: fixedNow },
    );

    expect(response.status).toBe(401);
  });

  it("verifies AgentPhone HMAC signatures", () => {
    const rawBody = JSON.stringify({ event: "agent.call_ended" });
    const signature = signatureFor({
      rawBody,
      timestamp: fixedTimestamp,
      secret: "whsec_test",
    });

    expect(
      verifyAgentPhoneWebhookSignature({
        rawBody,
        signature,
        timestamp: fixedTimestamp,
        secret: "whsec_test",
        now: fixedNow,
      }),
    ).toBe(true);
  });
});

function signedRequest(
  payload: unknown,
  options: { secret: string; webhookId: string },
): Request {
  const rawBody = JSON.stringify(payload);
  return new Request("https://followup.local/webhooks/agentphone", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Webhook-ID": options.webhookId,
      "X-Webhook-Event": "agent.message",
      "X-Webhook-Timestamp": fixedTimestamp,
      "X-Webhook-Signature": signatureFor({
        rawBody,
        timestamp: fixedTimestamp,
        secret: options.secret,
      }),
    },
    body: rawBody,
  });
}

function signatureFor(input: {
  rawBody: string;
  timestamp: string;
  secret: string;
}): string {
  return `sha256=${createHmac("sha256", input.secret)
    .update(`${input.timestamp}.${input.rawBody}`)
    .digest("hex")}`;
}
