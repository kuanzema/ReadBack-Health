import type { PaymentQuoteRequest } from "@readback/contracts";

export function createPaymentQuoteIdempotencyKeyFromRequest(
  request: PaymentQuoteRequest,
): string {
  return [
    request.patient_id,
    request.appointment.appointment_id,
    "copay",
    request.appointment.copay_cents,
    request.appointment.currency,
  ].join(":");
}
