import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import duplicateResult from "../examples/followup-result.skipped-duplicate.json";
import sentResult from "../examples/followup-result.sent.json";
import {
  FollowUpRequestSchema,
  FollowUpResultSchema,
} from "./followup";

describe("follow-up contracts", () => {
  it("parses the Chinese SMS appointment confirmation request", () => {
    expect(() => FollowUpRequestSchema.parse(appointmentSmsRequest)).not.toThrow();
  });

  it("parses the English email appointment confirmation request", () => {
    expect(() => FollowUpRequestSchema.parse(appointmentEmailRequest)).not.toThrow();
  });

  it("parses sent and duplicate follow-up results", () => {
    expect(() => FollowUpResultSchema.parse(sentResult)).not.toThrow();
    expect(() => FollowUpResultSchema.parse(duplicateResult)).not.toThrow();
  });

  it("rejects requested SMS without a phone number", () => {
    const result = FollowUpRequestSchema.safeParse({
      ...appointmentSmsRequest,
      recipient: {
        email: "emily@example.com",
      },
    });

    expect(result.success).toBe(false);
  });

  it("rejects requested email without an email address", () => {
    const result = FollowUpRequestSchema.safeParse({
      ...appointmentEmailRequest,
      recipient: {
        phone_e164: "+14155550123",
      },
    });

    expect(result.success).toBe(false);
  });
});
