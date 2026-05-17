import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopayStatusCard } from "./copay-status-card";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("CopayStatusCard", () => {
  it("renders paid copay confirmation details", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          copay: {
            paymentQuoteId: "pq_1",
            patientId: "pat_1",
            appointmentId: "appt_1",
            status: "paid",
            statusLabel: "Paid",
            amountDueCents: 2500,
            amountPaidCents: 2500,
            currency: "USD",
            paymentUrl: "https://invoice.stripe.com/i/test_123",
            providerInvoiceId: "in_123",
            updatedAt: "2026-05-17T16:04:10.000Z",
            paidAt: "2026-05-17T17:04:10.000Z",
          },
        }),
      }),
    );

    render(<CopayStatusCard patientId="pat_1" />);

    expect(await screen.findByText("Paid")).toBeTruthy();
    expect(screen.getAllByText("$25.00")).toHaveLength(2);
    expect(screen.getByText("in_123")).toBeTruthy();
    expect(screen.getByRole("link", { name: /open invoice/i }).getAttribute("href")).toBe(
      "https://invoice.stripe.com/i/test_123",
    );
  });

  it("renders an empty state when the patient has no copay invoice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ copay: null }),
      }),
    );

    render(<CopayStatusCard patientId="pat_2" />);

    await waitFor(() =>
      expect(screen.getByText("No copay invoice on file.")).toBeTruthy(),
    );
  });
});
