import { describe, expect, it, vi } from "vitest";
import { StripeInvoicePaymentProvider } from "./stripe";

describe("StripeInvoicePaymentProvider", () => {
  it("creates a customer, invoice item, invoice, and hosted invoice URL", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(
      async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ url: String(url), init: init ?? {} });
        if (String(url).endsWith("/customers")) {
          return new Response(JSON.stringify({ id: "cus_test_1" }), {
            status: 200,
          });
        }
        if (String(url).endsWith("/invoiceitems")) {
          return new Response(JSON.stringify({ id: "ii_test_1" }), {
            status: 200,
          });
        }
        if (String(url).endsWith("/invoices")) {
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
      },
    );
    const provider = new StripeInvoicePaymentProvider({
      secretKey: "sk_test_123",
      apiBaseUrl: "https://stripe.test/v1",
      fetch: fetchMock,
    });

    const result = await provider.createCopayInvoice({
      payment_quote_id: "pq_1",
      call_id: "call_1",
      patient_id: "pat_1",
      patient_display_name: "Emily Carter",
      contact_channel: "sms",
      language: "zh-CN",
      recipient: {
        phone_e164: "+14155550123",
        email: "patient@example.com",
      },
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

    expect(result).toEqual({
      provider: "stripe",
      provider_payment_id: "in_test_1",
      provider_customer_id: "cus_test_1",
      payment_url: "https://invoice.stripe.com/i/test_123",
    });
    expect(calls.map((call) => call.url)).toEqual([
      "https://stripe.test/v1/customers",
      "https://stripe.test/v1/invoiceitems",
      "https://stripe.test/v1/invoices",
      "https://stripe.test/v1/invoices/in_test_1/finalize",
    ]);
    expect(calls[1]?.init.body?.toString()).toContain("amount=2500");
    expect(calls[2]?.init.body?.toString()).toContain(
      "metadata%5Bcall_id%5D=call_1",
    );
    expect(calls[2]?.init.body?.toString()).toContain(
      "metadata%5Bappointment_provider_name%5D=Dr.+Lisa+Chen",
    );
    expect(calls[2]?.init.body?.toString()).toContain(
      "metadata%5Bcontact_channel%5D=sms",
    );
    expect(calls[2]?.init.body?.toString()).toContain(
      "metadata%5Blanguage%5D=zh-CN",
    );
    expect(calls[2]?.init.body?.toString()).toContain(
      "collection_method=send_invoice",
    );
    expect(calls[2]?.init.body?.toString()).toContain(
      "pending_invoice_items_behavior=include",
    );
    expect(calls[0]?.init.headers).toMatchObject({
      Authorization: "Bearer sk_test_123",
      "Idempotency-Key": "pat_1:appt_1:copay:2500:USD:customer",
    });
  });

  it("rejects a finalized Stripe invoice that is already paid", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith("/customers")) {
        return new Response(JSON.stringify({ id: "cus_test_1" }), {
          status: 200,
        });
      }
      if (String(url).endsWith("/invoiceitems")) {
        return new Response(JSON.stringify({ id: "ii_test_1" }), {
          status: 200,
        });
      }
      if (String(url).endsWith("/invoices")) {
        return new Response(JSON.stringify({ id: "in_test_1" }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          id: "in_test_1",
          amount_due: 2500,
          status: "paid",
          hosted_invoice_url: "https://invoice.stripe.com/i/test_123",
        }),
        { status: 200 },
      );
    });
    const provider = new StripeInvoicePaymentProvider({
      secretKey: "sk_test_123",
      apiBaseUrl: "https://stripe.test/v1",
      fetch: fetchMock,
    });

    await expect(
      provider.createCopayInvoice({
        payment_quote_id: "pq_1",
        call_id: "call_1",
        patient_id: "pat_1",
        patient_display_name: "Emily Carter",
        recipient: {
          phone_e164: "+14155550123",
          email: "patient@example.com",
        },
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
      }),
    ).rejects.toThrow("Stripe invoice is not payable");
  });

  it("retrieves the current Stripe invoice status before reusing a link", async () => {
    const fetchMock = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toBe("https://stripe.test/v1/invoices/in_test_1");
      return new Response(
        JSON.stringify({
          id: "in_test_1",
          amount_due: 2500,
          amount_paid: 2500,
          amount_remaining: 0,
          status: "paid",
          hosted_invoice_url: "https://invoice.stripe.com/i/test_paid",
          customer: "cus_test_1",
          status_transitions: {
            paid_at: 1779019200,
          },
        }),
        { status: 200 },
      );
    });
    const provider = new StripeInvoicePaymentProvider({
      secretKey: "sk_test_123",
      apiBaseUrl: "https://stripe.test/v1",
      fetch: fetchMock,
    });

    await expect(provider.retrieveCopayInvoice("in_test_1")).resolves.toEqual({
      provider: "stripe",
      provider_payment_id: "in_test_1",
      provider_customer_id: "cus_test_1",
      status: "paid",
      amount_due_cents: 2500,
      amount_paid_cents: 2500,
      amount_remaining_cents: 0,
      payment_url: "https://invoice.stripe.com/i/test_paid",
      paid_at: "2026-05-17T12:00:00.000Z",
    });
  });

  it("rejects a finalized Stripe invoice that does not include the copay amount", async () => {
    const fetchMock = vi.fn(
      async (url: string | URL | Request) => {
        if (String(url).endsWith("/customers")) {
          return new Response(JSON.stringify({ id: "cus_test_1" }), {
            status: 200,
          });
        }
        if (String(url).endsWith("/invoiceitems")) {
          return new Response(JSON.stringify({ id: "ii_test_1" }), {
            status: 200,
          });
        }
        if (String(url).endsWith("/invoices")) {
          return new Response(JSON.stringify({ id: "in_test_1" }), {
            status: 200,
          });
        }
        return new Response(
          JSON.stringify({
            id: "in_test_1",
            amount_due: 0,
            status: "paid",
            hosted_invoice_url: "https://invoice.stripe.com/i/test_123",
          }),
          { status: 200 },
        );
      },
    );
    const provider = new StripeInvoicePaymentProvider({
      secretKey: "sk_test_123",
      apiBaseUrl: "https://stripe.test/v1",
      fetch: fetchMock,
    });

    await expect(
      provider.createCopayInvoice({
        payment_quote_id: "pq_1",
        call_id: "call_1",
        patient_id: "pat_1",
        patient_display_name: "Emily Carter",
        recipient: {
          phone_e164: "+14155550123",
          email: "patient@example.com",
        },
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
      }),
    ).rejects.toThrow("Stripe invoice amount mismatch");
  });

  it("rejects live secret keys by default", () => {
    expect(
      () => new StripeInvoicePaymentProvider({ secretKey: "sk_live_123" }),
    ).toThrow("Stripe test mode requires STRIPE_SECRET_KEY");
  });
});
