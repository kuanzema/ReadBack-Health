import { describe, expect, it } from "vitest";

import paymentQuoteRequest from "../../../packages/contracts/examples/payment-quote-request.copay.json";
import { createPaymentQuote, PaymentQuoteValidationError } from "./payment-service";
import { MockPaymentProvider } from "./payments/mock";
import type {
  CreateCopayInvoiceInput,
  PaymentProvider,
} from "./payments/types";
import { MemoryFollowUpStore } from "./store/memory";

const fixedNow = () => new Date("2026-05-17T16:04:10.000Z");

describe("createPaymentQuote", () => {
  it("creates and stores a mock copay payment link", async () => {
    const store = new MemoryFollowUpStore();
    const quote = await createPaymentQuote(paymentQuoteRequest, {
      provider: new MockPaymentProvider(),
      store,
      now: fixedNow,
      createPaymentQuoteId: () => "pq_test_1",
    });

    expect(quote).toMatchObject({
      payment_quote_id: "pq_test_1",
      patient_id: "pat_emily_carter",
      appointment_id: "appt_123",
      copay_cents: 2500,
      currency: "USD",
      status: "link_created",
      payment_url: "https://pay.test/readback/copay/pq_test_1",
      provider: "mock",
      created_at: "2026-05-17T16:04:10.000Z",
    });
    await expect(
      store.getPaymentQuoteByKey("pat_emily_carter:appt_123:copay:2500:USD"),
    ).resolves.toEqual(quote);
  });

  it("returns the existing quote instead of creating duplicate invoices", async () => {
    let attempts = 0;
    const provider: PaymentProvider = {
      name: "mock",
      async createCopayInvoice(input: CreateCopayInvoiceInput) {
        attempts += 1;
        return new MockPaymentProvider().createCopayInvoice(input);
      },
    };
    const store = new MemoryFollowUpStore();

    const first = await createPaymentQuote(paymentQuoteRequest, {
      provider,
      store,
      now: fixedNow,
      createPaymentQuoteId: () => "pq_test_1",
    });
    const second = await createPaymentQuote(paymentQuoteRequest, {
      provider,
      store,
      now: fixedNow,
      createPaymentQuoteId: () => "pq_test_2",
    });

    expect(first).toEqual(second);
    expect(attempts).toBe(1);
  });

  it("returns an unavailable quote when the payment provider fails", async () => {
    const provider: PaymentProvider = {
      name: "stripe",
      async createCopayInvoice() {
        throw new Error("Stripe unavailable");
      },
    };

    const quote = await createPaymentQuote(paymentQuoteRequest, {
      provider,
      store: new MemoryFollowUpStore(),
      now: fixedNow,
      createPaymentQuoteId: () => "pq_test_1",
    });

    expect(quote).toMatchObject({
      status: "unavailable",
      provider: "stripe",
      error_code: "payment_provider_error",
      error_message: "Stripe unavailable",
    });
  });

  it("rejects invalid payment quote requests", async () => {
    await expect(
      createPaymentQuote(
        {
          ...paymentQuoteRequest,
          appointment: {
            ...paymentQuoteRequest.appointment,
            copay_cents: 0,
          },
        },
        {
          provider: new MockPaymentProvider(),
          store: new MemoryFollowUpStore(),
        },
      ),
    ).rejects.toThrow(PaymentQuoteValidationError);
  });
});
