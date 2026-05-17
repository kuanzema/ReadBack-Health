import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import appointmentSmsWithPaymentRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.with-payment.json";
import { FollowUpRequestSchema } from "@readback/contracts";
import { resolveFollowUpChannel } from "./channel-router";
import { renderFollowUpMessage } from "./templates";

describe("renderFollowUpMessage", () => {
  it("renders Chinese SMS from the routed contract example", () => {
    const request = FollowUpRequestSchema.parse(appointmentSmsRequest);
    const route = resolveFollowUpChannel(request);

    const message = renderFollowUpMessage(request, route.channel);

    expect(message.subject).toBeUndefined();
    expect(message.html).toBeUndefined();
    expect(message.text).toContain("Redwood Family Health");
    expect(message.text).toContain("Dr. Lisa Chen");
    expect(message.text).toContain("5月17日上午9:20");
    expect(message.text).toContain("请提前10分钟到达");
  });

  it("renders English email from the routed contract example", () => {
    const request = FollowUpRequestSchema.parse(appointmentEmailRequest);
    const route = resolveFollowUpChannel(request);

    const message = renderFollowUpMessage(request, route.channel);

    expect(message.subject).toContain("Appointment Confirmation");
    expect(message.subject).toContain("Dr. Lisa Chen");
    expect(message.text).toContain("Hi Emily Carter");
    expect(message.text).toContain("May 18 at 10:40 AM");
    expect(message.text).toContain("Please arrive 10 minutes early");
    expect(message.html).toContain("Ridgeline Health");
    expect(message.html).toContain("Parking");
    expect(message.html).toContain("appointments@ridgelinehealth.org");
  });

  it("escapes HTML in email content", () => {
    const request = FollowUpRequestSchema.parse({
      ...appointmentEmailRequest,
      patient_display_name: "Emily <Carter>",
    });

    const message = renderFollowUpMessage(request, "email");

    expect(message.html).toContain("Emily &lt;Carter&gt;");
  });

  it("adds a copay payment link when a quote is attached", () => {
    const request = FollowUpRequestSchema.parse(appointmentSmsWithPaymentRequest);
    const message = renderFollowUpMessage(request, "sms");

    expect(message.text).toContain("预估自付额：$25.00");
    expect(message.text).toContain("https://invoice.stripe.com/i/test_123");
  });

});
