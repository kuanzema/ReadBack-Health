import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import { FollowUpRequestSchema, type FollowUpRequest } from "@readback/contracts";
import {
  ChannelRoutingError,
  resolveFollowUpChannel,
} from "./channel-router";

describe("resolveFollowUpChannel", () => {
  it("uses a valid requested SMS channel from a contract example", () => {
    const request = FollowUpRequestSchema.parse(appointmentSmsRequest);

    expect(resolveFollowUpChannel(request)).toEqual({
      channel: "sms",
      reason: "requested_channel",
    });
  });

  it("uses a valid requested email channel from a contract example", () => {
    const request = FollowUpRequestSchema.parse(appointmentEmailRequest);

    expect(resolveFollowUpChannel(request)).toEqual({
      channel: "email",
      reason: "requested_channel",
    });
  });

  it("falls back from preferred SMS to email when phone is missing", () => {
    const request = FollowUpRequestSchema.parse({
      ...appointmentSmsRequest,
      requested_channel: undefined,
      recipient: { email: "emily@example.com" },
    });

    expect(resolveFollowUpChannel(request)).toEqual({
      channel: "email",
      reason: "sms_missing_phone_fallback",
    });
  });

  it("defaults to SMS when no channel is requested and phone exists", () => {
    const request = FollowUpRequestSchema.parse({
      ...appointmentSmsRequest,
      requested_channel: undefined,
      preferred_contact_method: undefined,
    });

    expect(resolveFollowUpChannel(request)).toEqual({
      channel: "sms",
      reason: "default_sms",
    });
  });

  it("fails clearly when no contact method exists", () => {
    const parseResult = FollowUpRequestSchema.safeParse({
      ...appointmentSmsRequest,
      requested_channel: undefined,
      preferred_contact_method: undefined,
      recipient: {},
    });

    expect(parseResult.success).toBe(false);
    expect(() =>
      resolveFollowUpChannel({
        ...appointmentSmsRequest,
        requested_channel: undefined,
        preferred_contact_method: undefined,
        recipient: {},
      } as FollowUpRequest),
    ).toThrow(ChannelRoutingError);
  });
});
