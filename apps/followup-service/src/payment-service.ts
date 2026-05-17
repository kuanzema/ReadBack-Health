import {
  PaymentQuoteRequestSchema,
  type PaymentQuoteStatus,
  type PaymentQuote,
} from "@readback/contracts";
import { createPaymentQuoteIdempotencyKeyFromRequest } from "./payments/idempotency";
import type { PaymentProvider } from "./payments/types";
import type { FollowUpStore } from "./store/types";

export type CreatePaymentQuoteDependencies = {
  provider: PaymentProvider;
  store: FollowUpStore;
  now?: () => Date;
  createPaymentQuoteId?: () => string;
};

export class PaymentQuoteValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentQuoteValidationError";
  }
}

export async function createPaymentQuote(
  input: unknown,
  dependencies: CreatePaymentQuoteDependencies,
): Promise<PaymentQuote> {
  const parsed = PaymentQuoteRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new PaymentQuoteValidationError(parsed.error.message);
  }

  const request = parsed.data;
  const idempotencyKey = createPaymentQuoteIdempotencyKeyFromRequest(request);
  const claim = await dependencies.store.claimPaymentQuoteKey(idempotencyKey);
  if (
    !claim.claimed &&
    claim.existingQuote &&
    claim.existingQuote.status !== "unavailable"
  ) {
    return refreshExistingQuote({
      quote: claim.existingQuote,
      idempotencyKey,
      dependencies,
    });
  }

  const createdAt = (dependencies.now?.() ?? new Date()).toISOString();
  const paymentQuoteId =
    dependencies.createPaymentQuoteId?.() ?? defaultPaymentQuoteId();
  const description =
    request.description ??
    `Copay for ${request.appointment.provider_name} appointment on ${request.appointment.start_display}`;

  try {
    const invoice = await dependencies.provider.createCopayInvoice({
      payment_quote_id: paymentQuoteId,
      call_id: request.call_id,
      patient_id: request.patient_id,
      patient_display_name: request.patient_display_name,
      contact_channel: request.contact_channel,
      language: request.language,
      recipient: request.recipient,
      clinic: request.clinic,
      appointment: request.appointment,
      description,
      idempotency_key: idempotencyKey,
    });

    const quote: PaymentQuote = {
      payment_quote_id: paymentQuoteId,
      patient_id: request.patient_id,
      appointment_id: request.appointment.appointment_id,
      copay_cents: request.appointment.copay_cents,
      currency: request.appointment.currency,
      status: invoice.payment_url ? "link_created" : "estimated",
      payment_url: invoice.payment_url,
      provider: invoice.provider,
      provider_payment_id: invoice.provider_payment_id,
      provider_customer_id: invoice.provider_customer_id,
      payment_status: invoice.payment_url ? "open" : undefined,
      amount_paid_cents: 0,
      created_at: createdAt,
    };
    await dependencies.store.savePaymentQuote(idempotencyKey, quote);
    return quote;
  } catch (error) {
    const quote: PaymentQuote = {
      payment_quote_id: paymentQuoteId,
      patient_id: request.patient_id,
      appointment_id: request.appointment.appointment_id,
      copay_cents: request.appointment.copay_cents,
      currency: request.appointment.currency,
      status: "unavailable",
      provider: dependencies.provider.name,
      created_at: createdAt,
      error_code: "payment_provider_error",
      error_message:
        error instanceof Error ? error.message : "Payment provider error",
    };
    await dependencies.store.savePaymentQuote(idempotencyKey, quote);
    return quote;
  }
}

async function refreshExistingQuote(input: {
  quote: PaymentQuote;
  idempotencyKey: string;
  dependencies: CreatePaymentQuoteDependencies;
}): Promise<PaymentQuote> {
  if (
    !input.quote.provider_payment_id ||
    !input.dependencies.provider.retrieveCopayInvoice
  ) {
    return input.quote;
  }

  try {
    const status = await input.dependencies.provider.retrieveCopayInvoice(
      input.quote.provider_payment_id,
    );
    const amountMismatch =
      status.amount_due_cents !== input.quote.copay_cents;
    const quoteStatus = amountMismatch
      ? "unavailable"
      : paymentQuoteStatusFromInvoiceStatus(status);
    const updatedQuote: PaymentQuote = {
      ...input.quote,
      status: quoteStatus,
      payment_status: status.status,
      payment_url: status.payment_url ?? input.quote.payment_url,
      provider: status.provider,
      provider_payment_id: status.provider_payment_id,
      provider_customer_id:
        status.provider_customer_id ?? input.quote.provider_customer_id,
      amount_paid_cents: status.amount_paid_cents,
      paid_at: status.status === "paid" ? status.paid_at : undefined,
      error_code: amountMismatch
        ? "payment_provider_amount_mismatch"
        : undefined,
      error_message: amountMismatch
        ? `Stripe invoice amount mismatch: expected ${input.quote.copay_cents}, got ${status.amount_due_cents}`
        : undefined,
    };
    await input.dependencies.store.savePaymentQuote(
      input.idempotencyKey,
      updatedQuote,
    );
    return updatedQuote;
  } catch (error) {
    const unavailableQuote: PaymentQuote = {
      ...input.quote,
      status: "unavailable",
      payment_status: "unavailable",
      error_code: "payment_provider_status_error",
      error_message:
        error instanceof Error ? error.message : "Payment status refresh failed",
    };
    await input.dependencies.store.savePaymentQuote(
      input.idempotencyKey,
      unavailableQuote,
    );
    return unavailableQuote;
  }
}

function paymentQuoteStatusFromInvoiceStatus(status: {
  status: PaymentQuote["payment_status"];
  amount_remaining_cents: number;
  payment_url?: string;
}): PaymentQuoteStatus {
  if (
    status.status === "open" &&
    status.amount_remaining_cents > 0 &&
    status.payment_url
  ) {
    return "link_created";
  }
  if (status.status === "paid") {
    return "paid";
  }
  if (status.status === "void" || status.status === "uncollectible") {
    return status.status;
  }
  return "unavailable";
}

function defaultPaymentQuoteId(): string {
  return `pq_${Date.now()}`;
}
