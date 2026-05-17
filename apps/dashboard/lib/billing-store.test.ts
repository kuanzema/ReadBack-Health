import { vi } from "vitest";
vi.mock("server-only", () => ({}));

import { afterEach, describe, expect, it } from "vitest";

import {
  getLatestCopayStatusForPatient,
  mapCopayStatusRow,
  type CopayQuoteRow,
} from "./billing-store";

const baseRow: CopayQuoteRow = {
  idempotency_key: "pat_1:appt_1:copay:2500:USD",
  payment_quote_id: "pq_1",
  patient_id: "pat_1",
  appointment_id: "appt_1",
  status: "link_created",
  payment_status: "open",
  amount_due_cents: 2500,
  amount_paid_cents: 0,
  currency: "USD",
  payment_url: "https://invoice.stripe.com/i/test_123",
  provider: "stripe",
  provider_payment_id: "in_123",
  provider_customer_id: "cus_123",
  quote: null,
  created_at: "2026-05-17T16:04:10.000Z",
  updated_at: "2026-05-17T16:04:10.000Z",
  paid_at: null,
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("mapCopayStatusRow", () => {
  it("maps open linked invoices as sent", () => {
    expect(mapCopayStatusRow(baseRow)).toMatchObject({
      status: "sent",
      statusLabel: "Invoice sent",
      amountDueCents: 2500,
      amountPaidCents: 0,
      paymentUrl: "https://invoice.stripe.com/i/test_123",
      providerInvoiceId: "in_123",
    });
  });

  it("maps paid invoices from payment_status", () => {
    expect(
      mapCopayStatusRow({
        ...baseRow,
        status: "paid",
        payment_status: "paid",
        amount_paid_cents: 2500,
        paid_at: "2026-05-17T17:04:10.000Z",
      }),
    ).toMatchObject({
      status: "paid",
      statusLabel: "Paid",
      amountPaidCents: 2500,
      paidAt: "2026-05-17T17:04:10.000Z",
    });
  });

  it("falls back to quote json when scalar columns are sparse", () => {
    expect(
      mapCopayStatusRow({
        ...baseRow,
        payment_quote_id: null,
        status: null,
        payment_status: null,
        amount_due_cents: null,
        payment_url: null,
        quote: {
          payment_quote_id: "pq_from_json",
          patient_id: "pat_1",
          appointment_id: "appt_1",
          copay_cents: 3000,
          currency: "USD",
          status: "unavailable",
          created_at: "2026-05-17T16:04:10.000Z",
        },
      }),
    ).toMatchObject({
      paymentQuoteId: "pq_from_json",
      status: "unavailable",
      amountDueCents: 3000,
    });
  });
});

describe("getLatestCopayStatusForPatient", () => {
  it("returns an empty state when Supabase is not configured locally", async () => {
    vi.stubEnv("SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "");

    await expect(getLatestCopayStatusForPatient("pat_1")).resolves.toBeNull();
  });
});
