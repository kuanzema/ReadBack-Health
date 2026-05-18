import { describe, expect, it } from "vitest";

import smsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import paymentQuoteRequest from "../../../packages/contracts/examples/payment-quote-request.copay.json";
import {
  handleCopayFollowUpHttpRequest,
  handlePaymentQuoteHttpRequest,
} from "./payment-http-handler";
import { MockPaymentProvider } from "./payments/mock";
import { MockDeliveryProvider } from "./providers/mock";
import { MemoryFollowUpStore } from "./store/memory";

describe("payment HTTP handlers", () => {
  it("creates a copay quote link", async () => {
    const response = await handlePaymentQuoteHttpRequest(
      jsonPost("https://followup.local/payments/copay", paymentQuoteRequest),
      {
        paymentProvider: new MockPaymentProvider(),
        store: new MemoryFollowUpStore(),
        now: () => new Date("2026-05-17T16:04:10.000Z"),
        createPaymentQuoteId: () => "pq_http_1",
      },
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.quote).toMatchObject({
      payment_quote_id: "pq_http_1",
      status: "link_created",
      payment_url: "https://pay.test/readback/copay/pq_http_1",
    });
  });

  it("creates a copay link and sends it through the requested channel", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const response = await handleCopayFollowUpHttpRequest(
      jsonPost("https://followup.local/payments/copay/followup", smsRequest),
      {
        paymentProvider: new MockPaymentProvider(),
        deliveryProvider,
        store: new MemoryFollowUpStore(),
        now: () => new Date("2026-05-17T16:04:10.000Z"),
        createPaymentQuoteId: () => "pq_http_1",
        createResultId: () => "fur_http_1",
      },
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.quote).toMatchObject({
      status: "link_created",
      payment_url: "https://pay.test/readback/copay/pq_http_1",
    });
    expect(body.result).toMatchObject({
      result_id: "fur_http_1",
      status: "sent",
      resolved_channel: "sms",
    });
    expect(body.dashboard_payload).toMatchObject({
      event_type: "copay_invoice_sent",
      call_id: "call_2026_05_17_001",
      patient: {
        patient_id: "pat_emily_carter",
        display_name: "Emily Carter",
        preferred_contact_method: "sms",
      },
      appointment: {
        appointment_id: "appt_123",
        provider_name: "Dr. Lisa Chen",
        location_name: "Downtown Clinic",
      },
      billing: {
        invoice_id: "pq_http_1",
        invoice_type: "copay",
        amount_due_cents: 2500,
        amount_paid_cents: 0,
        currency: "USD",
        status: "open",
        payment_url: "https://pay.test/readback/copay/pq_http_1",
        provider: "mock",
      },
      delivery: {
        result_id: "fur_http_1",
        channel: "sms",
        status: "sent",
        provider: "mock",
      },
    });
    expect(deliveryProvider.sent[0]?.message.text).toContain(
      "https://pay.test/readback/copay/pq_http_1",
    );
  });

  it("sends the exact Stripe hosted invoice URL in the SMS body", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const stripePaymentUrl =
      "https://invoice.stripe.com/i/acct_test/test_invoice_123?s=ap";
    const response = await handleCopayFollowUpHttpRequest(
      jsonPost("https://followup.local/payments/copay/followup", {
        ...smsRequest,
        call_id: "call_stripe_sms_1",
        patient_id: "pat_stripe_sms_1",
        appointment: {
          ...smsRequest.appointment,
          appointment_id: "appt_stripe_sms_1",
        },
      }),
      {
        paymentProvider: {
          name: "stripe",
          async createCopayInvoice(input) {
            expect(input.contact_channel).toBe("sms");
            expect(input.language).toBe("zh-CN");
            return {
              provider: "stripe",
              provider_payment_id: "in_test_123",
              provider_customer_id: "cus_test_123",
              payment_url: stripePaymentUrl,
            };
          },
        },
        deliveryProvider,
        store: new MemoryFollowUpStore(),
        now: () => new Date("2026-05-17T16:04:10.000Z"),
        createPaymentQuoteId: () => "pq_stripe_sms_1",
        createResultId: () => "fur_stripe_sms_1",
      },
    );

    const body = await response.json();
    const sentMessage = deliveryProvider.sent[0]?.message.text;

    expect(response.status).toBe(200);
    expect(body.quote).toMatchObject({
      provider: "stripe",
      payment_url: stripePaymentUrl,
    });
    expect(body.dashboard_payload.billing).toMatchObject({
      provider: "stripe",
      payment_url: stripePaymentUrl,
      provider_invoice_id: "in_test_123",
    });
    expect(sentMessage).toContain(stripePaymentUrl);
    expect(sentMessage).toContain("安全付款链接");
    expect(sentMessage).not.toContain("https://pay.test");
  });

  it("does not send a reused Stripe invoice link after Stripe reports it paid", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const store = new MemoryFollowUpStore();
    const stripePaymentUrl =
      "https://invoice.stripe.com/i/acct_test/test_invoice_paid?s=ap";
    const paymentProvider = {
      name: "stripe" as const,
      async createCopayInvoice() {
        return {
          provider: "stripe" as const,
          provider_payment_id: "in_test_paid_reuse",
          provider_customer_id: "cus_test_paid_reuse",
          payment_url: stripePaymentUrl,
        };
      },
      async retrieveCopayInvoice() {
        return {
          provider: "stripe" as const,
          provider_payment_id: "in_test_paid_reuse",
          provider_customer_id: "cus_test_paid_reuse",
          status: "paid" as const,
          amount_due_cents: 2500,
          amount_paid_cents: 2500,
          amount_remaining_cents: 0,
          payment_url: stripePaymentUrl,
          paid_at: "2026-05-17T16:20:00.000Z",
        };
      },
    };

    const first = await handleCopayFollowUpHttpRequest(
      jsonPost("https://followup.local/payments/copay/followup", smsRequest),
      {
        paymentProvider,
        deliveryProvider,
        store,
        now: () => new Date("2026-05-17T16:04:10.000Z"),
        createPaymentQuoteId: () => "pq_paid_reuse",
        createResultId: () => "fur_paid_reuse_1",
      },
    );
    const second = await handleCopayFollowUpHttpRequest(
      jsonPost("https://followup.local/payments/copay/followup", {
        ...smsRequest,
        call_id: "call_paid_reuse_second",
      }),
      {
        paymentProvider,
        deliveryProvider,
        store,
        now: () => new Date("2026-05-17T16:05:10.000Z"),
        createPaymentQuoteId: () => "pq_should_not_create",
        createResultId: () => "fur_should_not_send",
      },
    );

    const secondBody = await second.json();
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(deliveryProvider.sent).toHaveLength(1);
    expect(secondBody).toMatchObject({
      skipped_reason: "invoice_not_payable",
      quote: {
        payment_quote_id: "pq_paid_reuse",
        status: "paid",
        payment_status: "paid",
      },
      dashboard_payload: {
        event_type: "copay_invoice_paid",
        billing: {
          status: "paid",
          amount_paid_cents: 2500,
          provider_invoice_id: "in_test_paid_reuse",
        },
      },
    });
  });

  it("does not send a follow-up when the copay link cannot be created", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const response = await handleCopayFollowUpHttpRequest(
      jsonPost("https://followup.local/payments/copay/followup", smsRequest),
      {
        paymentProvider: {
          name: "stripe",
          async createCopayInvoice() {
            throw new Error("Stripe unavailable");
          },
        },
        deliveryProvider,
        store: new MemoryFollowUpStore(),
        createPaymentQuoteId: () => "pq_http_1",
      },
    );

    expect(response.status).toBe(502);
    expect(deliveryProvider.sent).toHaveLength(0);
  });
});

function jsonPost(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
