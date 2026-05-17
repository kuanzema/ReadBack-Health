import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import { FollowUpRequestSchema } from "@readback/contracts";
import { resolveFollowUpChannel } from "../channel-router";
import { createFollowUpIdempotencyKeyFromRequest } from "../idempotency";
import { renderFollowUpMessage } from "../templates";
import { MockDeliveryProvider } from "./mock";

describe("MockDeliveryProvider", () => {
  it("records a rendered SMS produced from contract -> router -> idempotency -> template", async () => {
    const request = FollowUpRequestSchema.parse(appointmentSmsRequest);
    const route = resolveFollowUpChannel(request);
    const message = renderFollowUpMessage(request, route.channel);
    const idempotencyKey = createFollowUpIdempotencyKeyFromRequest(
      request,
      route.channel,
    );
    const provider = new MockDeliveryProvider();

    const result = await provider.sendSms({
      to_number: request.recipient.phone_e164!,
      message,
      idempotency_key: idempotencyKey,
    });

    expect(result).toEqual({
      provider: "mock",
      provider_message_id: "mock_sms_1",
    });
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0]).toMatchObject({
      channel: "sms",
      to_number: "+13127098123",
      idempotency_key: "call_2026_05_17_001:sms:appt_123:appointment_confirmed",
    });
  });

  it("records a rendered email produced from contract -> router -> idempotency -> template", async () => {
    const request = FollowUpRequestSchema.parse(appointmentEmailRequest);
    const route = resolveFollowUpChannel(request);
    const message = renderFollowUpMessage(request, route.channel);
    const idempotencyKey = createFollowUpIdempotencyKeyFromRequest(
      request,
      route.channel,
    );
    const provider = new MockDeliveryProvider();

    const result = await provider.sendEmail({
      to_email: request.recipient.email!,
      message,
      idempotency_key: idempotencyKey,
    });

    expect(result).toEqual({
      provider: "mock",
      provider_message_id: "mock_email_1",
    });
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0]).toMatchObject({
      channel: "email",
      to_email: "makuanze@gmail.com",
      idempotency_key: "call_2026_05_17_002:email:appt_124:appointment_confirmed",
    });
  });
});
