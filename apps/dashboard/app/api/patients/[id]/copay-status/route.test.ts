import { vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing-store", () => ({
  getLatestCopayStatusForPatient: vi.fn(),
}));

import { describe, expect, it } from "vitest";

import { getLatestCopayStatusForPatient } from "@/lib/billing-store";
import { GET } from "./route";

const mockedGetLatestCopayStatusForPatient = vi.mocked(
  getLatestCopayStatusForPatient,
);

describe("GET /api/patients/[id]/copay-status", () => {
  it("returns the latest copay status for the patient", async () => {
    mockedGetLatestCopayStatusForPatient.mockResolvedValueOnce({
      paymentQuoteId: "pq_1",
      patientId: "pat_1",
      appointmentId: "appt_1",
      status: "paid",
      statusLabel: "Paid",
      amountDueCents: 2500,
      amountPaidCents: 2500,
      currency: "USD",
    });

    const response = await GET(new Request("http://dashboard.test") as never, {
      params: Promise.resolve({ id: "pat_1" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      copay: {
        patientId: "pat_1",
        status: "paid",
        amountPaidCents: 2500,
      },
    });
  });

  it("returns a clear error when the billing query fails", async () => {
    mockedGetLatestCopayStatusForPatient.mockRejectedValueOnce(
      new Error("Supabase unavailable"),
    );

    const response = await GET(new Request("http://dashboard.test") as never, {
      params: Promise.resolve({ id: "pat_1" }),
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: "copay_status_failed",
      message: "Supabase unavailable",
    });
  });
});
