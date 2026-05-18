import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import appointmentSmsWithPaymentRequest from "../examples/followup-request.appointment-confirmed.sms.zh-CN.with-payment.json";
import duplicateResult from "../examples/followup-result.skipped-duplicate.json";
import paymentQuoteRequest from "../examples/payment-quote-request.copay.json";
import paymentQuote from "../examples/payment-quote.link-created.json";
import sentResult from "../examples/followup-result.sent.json";
import {
  CopayDashboardPayloadSchema,
  FollowUpRequestSchema,
  FollowUpResultSchema,
  PaymentQuoteRequestSchema,
  PaymentQuoteSchema,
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

  it("parses payment quotes and follow-ups carrying payment links", () => {
    expect(() => PaymentQuoteRequestSchema.parse(paymentQuoteRequest)).not.toThrow();
    expect(() => PaymentQuoteSchema.parse(paymentQuote)).not.toThrow();
    expect(() =>
      FollowUpRequestSchema.parse(appointmentSmsWithPaymentRequest),
    ).not.toThrow();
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

  it("rejects a link-created payment quote without a payment URL", () => {
    const result = PaymentQuoteSchema.safeParse({
      ...paymentQuote,
      payment_url: undefined,
    });

    expect(result.success).toBe(false);
  });

  it("parses a dashboard-ready copay invoice payload", () => {
    expect(() =>
      CopayDashboardPayloadSchema.parse({
        event_type: "copay_invoice_sent",
        call_id: "call_2026_05_17_001",
        patient: {
          patient_id: "pat_emily_carter",
          display_name: "Emily Carter",
          preferred_contact_method: "sms",
          recipient: {
            phone_e164: "+13127098123",
            email: "makuanze@gmail.com",
          },
        },
        appointment: {
          appointment_id: "appt_123",
          provider_name: "Dr. Lisa Chen",
          location_name: "Downtown Clinic",
          start_at: "2026-05-17T16:20:00Z",
          start_display: "5月17日上午9:20",
        },
        billing: {
          invoice_id: "pq_001",
          invoice_type: "copay",
          amount_due_cents: 2500,
          amount_paid_cents: 0,
          currency: "USD",
          status: "open",
          payment_url: "https://invoice.stripe.com/i/test_123",
          provider: "stripe",
          provider_invoice_id: "in_test_123",
          provider_customer_id: "cus_test_123",
          created_at: "2026-05-17T16:04:10.000Z",
        },
        delivery: {
          result_id: "fur_sms_1",
          channel: "sms",
          status: "sent",
          provider: "agentphone",
          provider_message_id: "sms_1",
          idempotency_key:
            "call_2026_05_17_001:sms:appt_123:appointment_confirmed",
          sent_at: "2026-05-17T16:04:10.000Z",
        },
      }),
    ).not.toThrow();
  });

  it("parses a dashboard-ready paid copay payload from Stripe webhooks", () => {
    expect(() =>
      CopayDashboardPayloadSchema.parse({
        event_type: "copay_invoice_paid",
        call_id: "call_2026_05_17_001",
        patient: {
          patient_id: "pat_emily_carter",
          display_name: "Emily Carter",
          recipient: {
            phone_e164: "+13127098123",
            email: "patient@example.com",
          },
        },
        appointment: {
          appointment_id: "appt_123",
          provider_name: "Dr. Lisa Chen",
          location_name: "Downtown Clinic",
          start_at: "2026-05-17T16:20:00Z",
          start_display: "May 17 at 9:20 AM",
        },
        billing: {
          invoice_id: "pq_001",
          invoice_type: "copay",
          amount_due_cents: 2500,
          amount_paid_cents: 2500,
          currency: "USD",
          status: "paid",
          payment_url: "https://invoice.stripe.com/i/test_123",
          provider: "stripe",
          provider_invoice_id: "in_test_123",
          provider_customer_id: "cus_test_123",
          created_at: "2026-05-17T16:04:10.000Z",
          paid_at: "2026-05-17T16:08:10.000Z",
        },
      }),
    ).not.toThrow();
  });

  it("rejects sent copay payloads without delivery details", () => {
    const result = CopayDashboardPayloadSchema.safeParse({
      event_type: "copay_invoice_sent",
      call_id: "call_2026_05_17_001",
      patient: {
        patient_id: "pat_emily_carter",
        display_name: "Emily Carter",
      },
      appointment: {
        appointment_id: "appt_123",
        provider_name: "Dr. Lisa Chen",
        location_name: "Downtown Clinic",
        start_at: "2026-05-17T16:20:00Z",
        start_display: "May 17 at 9:20 AM",
      },
      billing: {
        invoice_id: "pq_001",
        invoice_type: "copay",
        amount_due_cents: 2500,
        amount_paid_cents: 0,
        currency: "USD",
        status: "open",
      },
    });

    expect(result.success).toBe(false);
  });
});
