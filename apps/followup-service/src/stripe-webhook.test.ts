import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  handleStripeWebhookRequest,
  verifyStripeWebhookSignature,
} from "./stripe-webhook";

const fixedNow = () => new Date("2026-05-17T12:00:00.000Z");
const fixedTimestamp = "1779019200";

describe("Stripe webhook handling", () => {
  it("returns dashboard JSON when a copay invoice is paid", async () => {
    const response = await handleStripeWebhookRequest(
      signedStripeRequest(copayInvoicePaidEvent(), "whsec_test"),
      {
        secret: "whsec_test",
        processedWebhookIds: new Set<string>(),
        now: fixedNow,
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
      },
    });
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
