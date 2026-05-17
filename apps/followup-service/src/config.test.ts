import { describe, expect, it, vi } from "vitest";
import {
  createPaymentProvider,
  createFollowUpDeliveryProvider,
  FollowUpConfigError,
  readFollowUpServiceConfig,
  readStripePaymentConfig,
} from "./config";

describe("follow-up service config", () => {
  it("reads the required AgentPhone and AgentMail env shape", () => {
    const config = readFollowUpServiceConfig({
      AGENTPHONE_API_KEY: "phone_key",
      AGENTPHONE_AGENT_ID: "agent_123",
      AGENTPHONE_NUMBER_ID: "number_123",
      AGENTMAIL_API_KEY: "mail_key",
      AGENTMAIL_INBOX_ID: "markma@agentmail.to",
      NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_123",
      STRIPE_SECRET_KEY: "sk_test_123",
      STRIPE_WEBHOOK_SECRET: "whsec_123",
      STRIPE_PRICE_ID_COPAY: "price_123",
      STRIPE_INVOICE_DAYS_UNTIL_DUE: "14",
    });

    expect(config).toEqual({
      agentPhone: {
        apiBaseUrl: "https://api.agentphone.ai/v1",
        apiKey: "phone_key",
        agentId: "agent_123",
        numberId: "number_123",
      },
      agentMail: {
        apiBaseUrl: "https://api.agentmail.to/v0",
        apiKey: "mail_key",
        inboxId: "markma@agentmail.to",
      },
      stripe: {
        apiBaseUrl: "https://api.stripe.com/v1",
        publishableKey: "pk_test_123",
        secretKey: "sk_test_123",
        webhookSecret: "whsec_123",
        copayPriceId: "price_123",
        invoiceDaysUntilDue: 14,
        requireTestMode: true,
      },
    });
  });

  it("fails fast when required provider env vars are missing", () => {
    expect(() => readFollowUpServiceConfig({})).toThrow(FollowUpConfigError);
    expect(() => readFollowUpServiceConfig({})).toThrow(
      "Missing required env var: AGENTPHONE_API_KEY",
    );
  });

  it("creates a channel provider from env config", async () => {
    const fetchCalls: Array<[string, RequestInit]> = [];
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        fetchCalls.push([String(url), init ?? {}]);
        return new Response(JSON.stringify({ id: "provider_msg_1" }), {
          status: 200,
        });
      },
    );
    const provider = createFollowUpDeliveryProvider(
      readFollowUpServiceConfig({
        AGENTPHONE_API_BASE_URL: "https://phone.test/v1",
        AGENTPHONE_API_KEY: "phone_key",
        AGENTPHONE_AGENT_ID: "agent_123",
        AGENTMAIL_API_BASE_URL: "https://mail.test/v0",
        AGENTMAIL_API_KEY: "mail_key",
        AGENTMAIL_INBOX_ID: "markma@agentmail.to",
      }),
      { fetch: fetchMock },
    );

    await provider.sendSms({
      to_number: "+16185550100",
      message: { text: "Confirmed" },
      idempotency_key: "call_1:sms:appt_1:appointment_confirmed",
    });
    await provider.sendEmail({
      to_email: "patient@example.com",
      message: {
        subject: "Confirmed",
        text: "Confirmed",
      },
      idempotency_key: "call_1:email:appt_1:appointment_confirmed",
    });

    expect(fetchCalls[0]?.[0]).toBe("https://phone.test/v1/messages");
    expect(fetchCalls[1]?.[0]).toBe(
      "https://mail.test/v0/inboxes/markma%40agentmail.to/messages/send",
    );
    expect(provider.providerForChannel?.("sms")).toBe("agentphone");
    expect(provider.providerForChannel?.("email")).toBe("agentmail");
  });

  it("creates a test-mode Stripe payment provider when a test secret is set", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      const path = String(url);
      if (path.endsWith("/customers")) {
        return new Response(JSON.stringify({ id: "cus_test_1" }), {
          status: 200,
        });
      }
      if (path.endsWith("/invoiceitems")) {
        return new Response(JSON.stringify({ id: "ii_test_1" }), {
          status: 200,
        });
      }
      if (path.endsWith("/invoices")) {
        return new Response(JSON.stringify({ id: "in_test_1" }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          id: "in_test_1",
          amount_due: 2500,
          status: "open",
          hosted_invoice_url: "https://invoice.stripe.com/i/test_123",
        }),
        { status: 200 },
      );
    });

    const provider = createPaymentProvider(
      readFollowUpServiceConfig({
        AGENTPHONE_API_KEY: "phone_key",
        AGENTPHONE_AGENT_ID: "agent_123",
        AGENTMAIL_API_KEY: "mail_key",
        AGENTMAIL_INBOX_ID: "markma@agentmail.to",
        STRIPE_API_BASE_URL: "https://stripe.test/v1",
        STRIPE_SECRET_KEY: "sk_test_123",
      }),
      { fetch: fetchMock },
    );

    const result = await provider.createCopayInvoice({
      payment_quote_id: "pq_1",
      patient_id: "pat_1",
      patient_display_name: "Emily Carter",
      recipient: { email: "patient@example.com" },
      appointment: {
        appointment_id: "appt_1",
        provider_name: "Dr. Lisa Chen",
        location_name: "Downtown Clinic",
        start_at: "2026-05-17T16:20:00Z",
        start_display: "May 17 at 9:20 AM",
        copay_cents: 2500,
        currency: "USD",
      },
      description: "Copay for appointment",
      idempotency_key: "pat_1:appt_1:copay:2500:USD",
    });

    expect(result).toMatchObject({
      provider: "stripe",
      provider_payment_id: "in_test_1",
      provider_customer_id: "cus_test_1",
      payment_url: "https://invoice.stripe.com/i/test_123",
    });
  });

  it("reads Stripe payment config without delivery provider env vars", () => {
    expect(
      readStripePaymentConfig({
        STRIPE_API_BASE_URL: "https://stripe.test/v1",
        STRIPE_SECRET_KEY: "sk_test_123",
        STRIPE_INVOICE_DAYS_UNTIL_DUE: "14",
      }),
    ).toMatchObject({
      apiBaseUrl: "https://stripe.test/v1",
      secretKey: "sk_test_123",
      invoiceDaysUntilDue: 14,
      requireTestMode: true,
    });
  });
});
