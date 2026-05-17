import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import { FollowUpRequestSchema } from "@readback/contracts";
import { resolveFollowUpChannel } from "./channel-router";
import {
  createFollowUpIdempotencyKey,
  createFollowUpIdempotencyKeyFromRequest,
} from "./idempotency";

describe("follow-up idempotency", () => {
  it("derives the expected key from explicit parts", () => {
    expect(
      createFollowUpIdempotencyKey({
        call_id: "call_2026_05_17_001",
        channel: "sms",
        appointment_id: "appt_123",
        followup_reason: "appointment_confirmed",
      }),
    ).toBe("call_2026_05_17_001:sms:appt_123:appointment_confirmed");
  });

  it("connects contract parsing and channel routing to key creation", () => {
    const request = FollowUpRequestSchema.parse(appointmentSmsRequest);
    const route = resolveFollowUpChannel(request);

    expect(createFollowUpIdempotencyKeyFromRequest(request, route.channel)).toBe(
      "call_2026_05_17_001:sms:appt_123:appointment_confirmed",
    );
  });

  it("uses different keys for different resolved channels", () => {
    const smsRequest = FollowUpRequestSchema.parse(appointmentSmsRequest);
    const emailRequest = FollowUpRequestSchema.parse(appointmentEmailRequest);

    const smsRoute = resolveFollowUpChannel(smsRequest);
    const emailRoute = resolveFollowUpChannel(emailRequest);

    expect(createFollowUpIdempotencyKeyFromRequest(smsRequest, smsRoute.channel)).not.toBe(
      createFollowUpIdempotencyKeyFromRequest(emailRequest, emailRoute.channel),
    );
  });
});
