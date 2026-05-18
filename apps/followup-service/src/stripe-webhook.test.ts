import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  handleStripeWebhookRequest,
  verifyStripeWebhookSignature,
} from "./stripe-webhook";
import { MockDeliveryProvider } from "./providers/mock";
import { MemoryFollowUpStore } from "./store/memory";

const fixedNow = () => new Date("2026-05-17T12:00:00.000Z");
const fixedTimestamp = "1779019200";

describe("Stripe webhook handling", () => {
  it("returns dashboard JSON when a copay invoice is paid", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const response = await handleStripeWebhookRequest(
      signedStripeRequest(copayInvoicePaidEvent(), "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        deliveryProvider,
        now: fixedNow,
        createResultId: () => "pcr_paid_1",
      },
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      ok: true,
      duplicate: false,
      handled: true,
      event_id: "evt_invoice_paid_1",
      event_type: "invoice.paid",
      dashboard_payload: {
        event_type: "copay_invoice_paid",
        call_id: "call_2026_05_17_001",
        patient: {
          patient_id: "pat_emily_carter",
          display_name: "Emily Carter",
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
          amount_paid_cents: 2500,
          currency: "USD",
          status: "paid",
          payment_url: "https://invoice.stripe.com/i/test_123",
          provider: "stripe",
          provider_invoice_id: "in_test_1",
          provider_customer_id: "cus_test_1",
          created_at: "2026-05-17T11:58:20.000Z",
          paid_at: "2026-05-17T12:00:00.000Z",
        },
        delivery: {
          result_id: "pcr_paid_1",
          channel: "sms",
          status: "sent",
          provider: "mock",
          provider_message_id: "mock_sms_1",
          idempotency_key: "in_test_1:payment_confirmation",
          sent_at: "2026-05-17T12:00:00.000Z",
        },
      },
      confirmation_delivery: {
        result_id: "pcr_paid_1",
        channel: "sms",
        status: "sent",
        provider: "mock",
        provider_message_id: "mock_sms_1",
      },
    });
    expect(deliveryProvider.sent[0]).toMatchObject({
      channel: "sms",
      to_number: "+13127098123",
      idempotency_key: "in_test_1:payment_confirmation",
    });
    expect(deliveryProvider.sent[0]?.message.text).toContain(
      "Payment received",
    );
    expect(deliveryProvider.sent[0]?.message.text).toContain("$25.00");
  });

  it("sends paid copay confirmation by email when email was selected", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const event = copayInvoicePaidEvent();
    event.data.object.metadata = {
      ...(event.data.object.metadata as Record<string, string>),
      contact_channel: "email",
      language: "en",
    };

    const response = await handleStripeWebhookRequest(
      signedStripeRequest(event, "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        deliveryProvider,
        now: fixedNow,
        createResultId: () => "pcr_paid_email_1",
      },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.dashboard_payload.delivery).toMatchObject({
      result_id: "pcr_paid_email_1",
      channel: "email",
      status: "sent",
      provider: "mock",
    });
    expect(deliveryProvider.sent[0]).toMatchObject({
      channel: "email",
      to_email: "patient@example.com",
    });
    expect(deliveryProvider.sent[0]?.message.subject).toBe(
      "Payment Confirmation - $25.00 copay",
    );
  });

  it("falls back to email when the selected SMS confirmation fails", async () => {
    const attempts: string[] = [];
    const deliveryProvider = {
      name: "agentphone" as const,
      providerForChannel(channel: "sms" | "email") {
        return channel === "sms"
          ? ("agentphone" as const)
          : ("agentmail" as const);
      },
      async sendSms() {
        attempts.push("sms");
        throw new Error("AgentPhone 502");
      },
      async sendEmail() {
        attempts.push("email");
        return {
          provider: "agentmail" as const,
          provider_message_id: "agentmail_fallback_1",
        };
      },
    };

    const response = await handleStripeWebhookRequest(
      signedStripeRequest(copayInvoicePaidEvent(), "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        deliveryProvider,
        now: fixedNow,
        createResultId: () => "pcr_fallback_1",
      },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(attempts).toEqual(["sms", "email"]);
    expect(body.dashboard_payload.delivery).toMatchObject({
      result_id: "pcr_fallback_1",
      channel: "email",
      status: "sent",
      provider: "agentmail",
      provider_message_id: "agentmail_fallback_1",
    });
    expect(body.confirmation_delivery).toMatchObject({
      channel: "email",
      status: "sent",
      provider: "agentmail",
      fallback_from_channel: "sms",
    });
  });

  it("persists Stripe paid state into the local payment quote store", async () => {
    const store = new MemoryFollowUpStore();
    await store.savePaymentQuote("pat_emily_carter:appt_123:copay:2500:USD", {
      payment_quote_id: "pq_http_1",
      patient_id: "pat_emily_carter",
      appointment_id: "appt_123",
      copay_cents: 2500,
      currency: "USD",
      status: "link_created",
      payment_url: "https://invoice.stripe.com/i/test_123",
      provider: "stripe",
      provider_payment_id: "in_test_1",
      provider_customer_id: "cus_test_1",
      payment_status: "open",
      amount_paid_cents: 0,
      created_at: "2026-05-17T11:58:20.000Z",
    });

    const response = await handleStripeWebhookRequest(
      signedStripeRequest(copayInvoicePaidEvent(), "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        deliveryProvider: new MockDeliveryProvider(),
        store,
        now: fixedNow,
      },
    );

    expect(response.status).toBe(200);
    await expect(
      store.getPaymentQuoteByKey("pat_emily_carter:appt_123:copay:2500:USD"),
    ).resolves.toMatchObject({
      status: "paid",
      payment_status: "paid",
      amount_paid_cents: 2500,
      paid_at: "2026-05-17T12:00:00.000Z",
    });
  });

  it("dedupes payment confirmations across multiple paid invoice event types", async () => {
    const deliveryProvider = new MockDeliveryProvider();
    const processedWebhookIds = new Set<string>();
    const succeeded = copayInvoicePaidEvent();
    succeeded.id = "evt_invoice_payment_succeeded_1";
    succeeded.type = "invoice.payment_succeeded";
    const paid = copayInvoicePaidEvent();
    paid.id = "evt_invoice_paid_2";
    paid.type = "invoice.paid";

    const first = await handleStripeWebhookRequest(
      signedStripeRequest(succeeded, "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds,
        deliveryProvider,
        now: fixedNow,
      },
    );
    const second = await handleStripeWebhookRequest(
      signedStripeRequest(paid, "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds,
        deliveryProvider,
        now: fixedNow,
      },
    );

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(deliveryProvider.sent).toHaveLength(1);
    await expect(second.json()).resolves.toMatchObject({
      confirmation_delivery: {
        status: "skipped",
        error_code: "duplicate_payment_confirmation",
      },
    });
  });

  it("retries payment confirmation on a sibling paid event after delivery fails", async () => {
    const processedWebhookIds = new Set<string>();
    const deliveryProvider = {
      name: "mock" as const,
      attempts: 0,
      async sendSms() {
        this.attempts += 1;
        if (this.attempts === 1) {
          throw new Error("AgentPhone timeout");
        }
        return {
          provider: "mock" as const,
          provider_message_id: "mock_sms_retry_2",
        };
      },
      async sendEmail() {
        throw new Error("not used");
      },
    };
    const succeeded = copayInvoicePaidEvent();
    succeeded.id = "evt_invoice_payment_succeeded_1";
    succeeded.type = "invoice.payment_succeeded";
    delete (succeeded.data.object.metadata as Record<string, string>).patient_email;
    const paid = copayInvoicePaidEvent();
    paid.id = "evt_invoice_paid_2";
    paid.type = "invoice.paid";
    delete (paid.data.object.metadata as Record<string, string>).patient_email;

    const first = await handleStripeWebhookRequest(
      signedStripeRequest(succeeded, "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds,
        deliveryProvider,
        now: fixedNow,
      },
    );
    const second = await handleStripeWebhookRequest(
      signedStripeRequest(paid, "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds,
        deliveryProvider,
        now: fixedNow,
      },
    );

    expect(first.status).toBe(503);
    expect(second.status).toBe(200);
    await expect(first.json()).resolves.toMatchObject({
      ok: false,
      confirmation_delivery: {
        status: "failed",
        error_code: "provider_error",
      },
    });
    await expect(second.json()).resolves.toMatchObject({
      confirmation_delivery: {
        status: "sent",
        provider_message_id: "mock_sms_retry_2",
      },
    });
    expect(deliveryProvider.attempts).toBe(2);
  });

  it("dedupes repeated Stripe event ids", async () => {
    const processedWebhookIds = new Set<string>();
    const event = copayInvoicePaidEvent();

    const first = await handleStripeWebhookRequest(
      signedStripeRequest(event, "whsec_test"),
      { secret: "whsec_test", processedWebhookIds, now: fixedNow },
    );
    const second = await handleStripeWebhookRequest(
      signedStripeRequest(event, "whsec_test"),
      { secret: "whsec_test", processedWebhookIds, now: fixedNow },
    );

    expect(first.status).toBe(200);
    await expect(second.json()).resolves.toMatchObject({
      ok: true,
      duplicate: true,
      handled: false,
    });
  });

  it("acknowledges non-copay invoice events without dashboard payloads", async () => {
    const event = copayInvoicePaidEvent();
    event.data.object.metadata = {};

    const response = await handleStripeWebhookRequest(
      signedStripeRequest(event, "whsec_test"),
      { secret: "whsec_test", now: fixedNow },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      duplicate: false,
      handled: false,
    });
  });

  it("rejects invalid signatures when a secret is configured", async () => {
    const response = await handleStripeWebhookRequest(
      new Request("https://followup.local/webhooks/stripe", {
        method: "POST",
        headers: {
          "Stripe-Signature": `t=${fixedTimestamp},v1=bad`,
        },
        body: JSON.stringify(copayInvoicePaidEvent()),
      }),
      { secret: "whsec_test", now: fixedNow },
    );

    expect(response.status).toBe(401);
  });

  it("verifies Stripe webhook signatures", () => {
    const rawBody = JSON.stringify(copayInvoicePaidEvent());

    expect(
      verifyStripeWebhookSignature({
        rawBody,
        signature: stripeSignatureFor({ rawBody, secret: "whsec_test" }),
        secret: "whsec_test",
        now: fixedNow,
      }),
    ).toBe(true);
  });
});

function signedStripeRequest(payload: unknown, secret: string): Request {
  const rawBody = JSON.stringify(payload);
  return new Request("https://followup.local/webhooks/stripe", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Stripe-Signature": stripeSignatureFor({ rawBody, secret }),
    },
    body: rawBody,
  });
}

function stripeSignatureFor(input: { rawBody: string; secret: string }): string {
  return `t=${fixedTimestamp},v1=${createHmac("sha256", input.secret)
    .update(`${fixedTimestamp}.${input.rawBody}`)
    .digest("hex")}`;
}

function copayInvoicePaidEvent(): {
  id: string;
  type: string;
  created: number;
  data: { object: Record<string, unknown> };
} {
  return {
    id: "evt_invoice_paid_1",
    type: "invoice.paid",
    created: 1779019200,
    data: {
      object: {
        id: "in_test_1",
        object: "invoice",
        customer: "cus_test_1",
        hosted_invoice_url: "https://invoice.stripe.com/i/test_123",
        amount_due: 2500,
        amount_paid: 2500,
        currency: "usd",
        status: "paid",
        created: 1779019100,
        status_transitions: {
          paid_at: 1779019200,
        },
        metadata: {
          payment_quote_id: "pq_http_1",
          call_id: "call_2026_05_17_001",
          patient_id: "pat_emily_carter",
          patient_display_name: "Emily Carter",
          contact_channel: "sms",
          language: "en",
          patient_phone_e164: "+13127098123",
          patient_email: "patient@example.com",
          appointment_id: "appt_123",
          appointment_provider_name: "Dr. Lisa Chen",
          appointment_location_name: "Downtown Clinic",
          appointment_start_at: "2026-05-17T16:20:00Z",
          appointment_start_display: "May 17 at 9:20 AM",
        },
      },
    },
  };
}
