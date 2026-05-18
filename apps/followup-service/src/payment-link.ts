import type { PaymentLinkFetcher } from "./followup-service";

export function createDashboardPaymentLinkFetcher(opts: {
  baseUrl: string;
  fetchImpl?: typeof fetch;
}): PaymentLinkFetcher {
  const base = opts.baseUrl.replace(/\/$/, "");
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  return async (input) => {
    const response = await fetchImpl(`${base}/api/payments/quote`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        patient_id: input.patientId,
        appointment_id: input.appointmentId,
        copay_cents: input.copayCents,
      }),
    });
    if (!response.ok) {
      throw new Error(`dashboard /api/payments/quote ${response.status}`);
    }
    const quote = (await response.json()) as { payment_url?: string };
    return { paymentUrl: quote.payment_url };
  };
}

export function createPaymentLinkFetcherFromEnv(
  env: Record<string, string | undefined>,
): PaymentLinkFetcher | undefined {
  const baseUrl =
    env.DASHBOARD_API_BASE_URL ??
    env.APP_BASE_URL ??
    env.NEXT_PUBLIC_APP_BASE_URL;
  if (!baseUrl) return undefined;
  return createDashboardPaymentLinkFetcher({ baseUrl });
}
