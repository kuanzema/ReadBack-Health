import { describe, expect, it, vi } from "vitest";
import {
  createFollowUpDeliveryProvider,
  FollowUpConfigError,
  readFollowUpServiceConfig,
} from "./config";

describe("follow-up service config", () => {
  it("reads the required AgentPhone and AgentMail env shape", () => {
    const config = readFollowUpServiceConfig({
      AGENTPHONE_API_KEY: "phone_key",
      AGENTPHONE_AGENT_ID: "agent_123",
      AGENTPHONE_NUMBER_ID: "number_123",
      AGENTMAIL_API_KEY: "mail_key",
      AGENTMAIL_INBOX_ID: "markma@agentmail.to",
    });

    expect(config).toEqual({
      agentPhone: {
        apiBaseUrl: "https://api.agentphone.ai/v1",
        apiKey: "phone_key",
        agentId: "agent_123",
        numberId: "number_123",
      },
      agentMail: {
        apiBaseUrl: "https://api.agentmail.to/v0",
        apiKey: "mail_key",
        inboxId: "markma@agentmail.to",
      },
    });
  });

  it("fails fast when required provider env vars are missing", () => {
    expect(() => readFollowUpServiceConfig({})).toThrow(FollowUpConfigError);
    expect(() => readFollowUpServiceConfig({})).toThrow(
      "Missing required env var: AGENTPHONE_API_KEY",
    );
  });

  it("creates a channel provider from env config", async () => {
    const fetchCalls: Array<[string, RequestInit]> = [];
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        fetchCalls.push([String(url), init ?? {}]);
        return new Response(JSON.stringify({ id: "provider_msg_1" }), {
          status: 200,
        });
      },
    );
    const provider = createFollowUpDeliveryProvider(
      readFollowUpServiceConfig({
        AGENTPHONE_API_BASE_URL: "https://phone.test/v1",
        AGENTPHONE_API_KEY: "phone_key",
        AGENTPHONE_AGENT_ID: "agent_123",
        AGENTMAIL_API_BASE_URL: "https://mail.test/v0",
        AGENTMAIL_API_KEY: "mail_key",
        AGENTMAIL_INBOX_ID: "markma@agentmail.to",
      }),
      { fetch: fetchMock },
    );

    await provider.sendSms({
      to_number: "+16185550100",
      message: { text: "Confirmed" },
      idempotency_key: "call_1:sms:appt_1:appointment_confirmed",
    });
    await provider.sendEmail({
      to_email: "patient@example.com",
      message: {
        subject: "Confirmed",
        text: "Confirmed",
      },
      idempotency_key: "call_1:email:appt_1:appointment_confirmed",
    });

    expect(fetchCalls[0]?.[0]).toBe("https://phone.test/v1/messages");
    expect(fetchCalls[1]?.[0]).toBe(
      "https://mail.test/v0/inboxes/markma%40agentmail.to/messages/send",
    );
    expect(provider.providerForChannel?.("sms")).toBe("agentphone");
    expect(provider.providerForChannel?.("email")).toBe("agentmail");
  });
});
