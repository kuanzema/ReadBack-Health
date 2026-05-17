import { describe, expect, it, vi } from "vitest";
import { ChannelDeliveryProvider } from "./channel-provider";
import type { DeliveryProvider } from "./types";

const smsMessage = {
  channel: "sms" as const,
  language: "en" as const,
  text: "SMS body",
};

const emailMessage = {
  channel: "email" as const,
  language: "en" as const,
  subject: "Email subject",
  text: "Email body",
};

describe("ChannelDeliveryProvider", () => {
  it("delegates SMS and email to their channel-specific providers", async () => {
    const smsProvider: DeliveryProvider = {
      name: "agentphone",
      sendSms: vi.fn(async () => ({
        provider: "agentphone" as const,
        provider_message_id: "sms_123",
      })),
      sendEmail: vi.fn(),
    };
    const emailProvider: DeliveryProvider = {
      name: "agentmail",
      sendSms: vi.fn(),
      sendEmail: vi.fn(async () => ({
        provider: "agentmail" as const,
        provider_message_id: "email_123",
      })),
    };
    const provider = new ChannelDeliveryProvider({
      smsProvider,
      emailProvider,
    });

    await expect(
      provider.sendSms({
        to_number: "+16185550100",
        message: smsMessage,
        idempotency_key: "call_1:sms:appt_1:appointment_confirmed",
      }),
    ).resolves.toMatchObject({ provider: "agentphone" });
    await expect(
      provider.sendEmail({
        to_email: "patient@example.com",
        message: emailMessage,
        idempotency_key: "call_1:email:appt_1:appointment_confirmed",
      }),
    ).resolves.toMatchObject({ provider: "agentmail" });

    expect(smsProvider.sendSms).toHaveBeenCalledOnce();
    expect(emailProvider.sendEmail).toHaveBeenCalledOnce();
    expect(provider.providerForChannel("sms")).toBe("agentphone");
    expect(provider.providerForChannel("email")).toBe("agentmail");
  });
});
