import { describe, expect, it } from "vitest";
import emailRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import smsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import { handleFollowUpHttpRequest } from "./http-handler";
import { ChannelDeliveryProvider } from "./providers/channel-provider";
import { MockDeliveryProvider } from "./providers/mock";
import { MemoryFollowUpStore } from "./store/memory";

describe("handleFollowUpHttpRequest", () => {
  it("accepts a fake Alison SMS payload and returns a sent result", async () => {
    const provider = new MockDeliveryProvider();
    const store = new MemoryFollowUpStore();

    const response = await handleFollowUpHttpRequest(
      jsonPost(smsRequest),
      {
        provider,
        store,
        now: () => new Date("2026-05-17T12:00:00.000Z"),
        createResultId: () => "fur_sms_1",
      },
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.result).toMatchObject({
      result_id: "fur_sms_1",
      resolved_channel: "sms",
      status: "sent",
      provider: "mock",
    });
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0]?.channel).toBe("sms");
  });

  it("connects contract parsing, channel provider routing, templates, and storage", async () => {
    const store = new MemoryFollowUpStore();
    const sentEmails: Array<{ subject?: string }> = [];
    const provider = new ChannelDeliveryProvider({
      smsProvider: {
        name: "agentphone",
        sendSms: async () => ({
          provider: "agentphone",
          provider_message_id: "sms_1",
        }),
      },
      emailProvider: {
        name: "agentmail",
        sendEmail: async (input) => {
          sentEmails.push({ subject: input.message.subject });
          return {
            provider: "agentmail",
            provider_message_id: "email_1",
          };
        },
      },
    });

    const response = await handleFollowUpHttpRequest(
      jsonPost(emailRequest),
      {
        provider,
        store,
        now: () => new Date("2026-05-17T12:00:00.000Z"),
        createResultId: () => "fur_email_1",
      },
    );

    const body = await response.json();
    const saved = await store.getFollowUpResultByKey(
      body.result.idempotency_key,
    );

    expect(response.status).toBe(200);
    expect(body.result).toMatchObject({
      resolved_channel: "email",
      status: "sent",
      provider: "agentmail",
    });
    expect(saved).toMatchObject({
      result_id: "fur_email_1",
      resolved_channel: "email",
    });
    expect(sentEmails[0]?.subject).toContain("Appointment Confirmation");
  });

  it("returns 400 for invalid JSON and validation errors", async () => {
    const dependencies = {
      provider: new MockDeliveryProvider(),
      store: new MemoryFollowUpStore(),
    };

    const invalidJson = await handleFollowUpHttpRequest(
      new Request("https://followup.local/followups", {
        method: "POST",
        body: "{",
      }),
      dependencies,
    );
    const invalidPayload = await handleFollowUpHttpRequest(
      jsonPost({ call_id: "call_missing_fields" }),
      dependencies,
    );

    expect(invalidJson.status).toBe(400);
    expect(invalidPayload.status).toBe(400);
  });

  it("rejects non-POST requests", async () => {
    const response = await handleFollowUpHttpRequest(
      new Request("https://followup.local/followups", { method: "GET" }),
      {
        provider: new MockDeliveryProvider(),
        store: new MemoryFollowUpStore(),
      },
    );

    expect(response.status).toBe(405);
  });
});

function jsonPost(body: unknown): Request {
  return new Request("https://followup.local/followups", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
