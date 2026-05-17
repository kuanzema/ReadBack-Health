import {
  FollowUpRequestSchema,
  type BillingInvoiceStatus,
  type CopayDashboardPayload,
  type FollowUpRequest,
  type FollowUpResult,
  type PaymentQuote,
} from "@readback/contracts";
import {
  sendFollowUp,
  FollowUpValidationError,
  type SendFollowUpDependencies,
} from "./followup-service";
import {
  createPaymentQuote,
  PaymentQuoteValidationError,
  type CreatePaymentQuoteDependencies,
} from "./payment-service";
import type { PaymentProvider } from "./payments/types";
import type { DeliveryProvider } from "./providers/types";
import { resolveFollowUpChannel } from "./channel-router";
import type { FollowUpStore } from "./store/types";

export type PaymentQuoteHttpDependencies = Omit<
  CreatePaymentQuoteDependencies,
  "provider"
> & {
  paymentProvider: PaymentProvider;
};

export type CopayFollowUpHttpDependencies = {
  paymentProvider: PaymentProvider;
  deliveryProvider: DeliveryProvider;
  store: FollowUpStore;
  now?: () => Date;
  createPaymentQuoteId?: () => string;
  createResultId?: () => string;
};

export async function handlePaymentQuoteHttpRequest(
  request: Request,
  dependencies: PaymentQuoteHttpDependencies,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "method_not_allowed", message: "Use POST /payments/copay" },
      { status: 405 },
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  try {
    const quote = await createPaymentQuote(body.value, {
      provider: dependencies.paymentProvider,
      store: dependencies.store,
      now: dependencies.now,
      createPaymentQuoteId: dependencies.createPaymentQuoteId,
    });
    return jsonResponse(
      { quote },
      { status: quote.status === "unavailable" ? 502 : 200 },
    );
  } catch (error) {
    if (error instanceof PaymentQuoteValidationError) {
      return jsonResponse(
        {
          error: "invalid_payment_quote_request",
          message: error.message,
        },
        { status: 400 },
      );
    }

    throw error;
  }
}

export async function handleCopayFollowUpHttpRequest(
  request: Request,
  dependencies: CopayFollowUpHttpDependencies,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      {
        error: "method_not_allowed",
        message: "Use POST /payments/copay/followup",
      },
      { status: 405 },
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.response;
  }

  const followUpRequest = FollowUpRequestSchema.safeParse(body.value);
  if (!followUpRequest.success) {
    return jsonResponse(
      {
        error: "invalid_followup_request",
        message: followUpRequest.error.message,
      },
      { status: 400 },
    );
  }

  const copayCents = followUpRequest.data.appointment.copay_cents;
  if (copayCents === undefined || copayCents <= 0) {
    return jsonResponse(
      {
        error: "missing_copay",
        message: "Copay follow-up requires appointment.copay_cents",
      },
      { status: 400 },
    );
  }

  const quote = await createPaymentQuote(
    {
      call_id: followUpRequest.data.call_id,
      patient_id: followUpRequest.data.patient_id,
      patient_display_name: followUpRequest.data.patient_display_name,
      contact_channel: resolveFollowUpChannel(followUpRequest.data).channel,
      language: followUpRequest.data.language,
      recipient: followUpRequest.data.recipient,
      clinic: followUpRequest.data.clinic,
      appointment: {
        ...followUpRequest.data.appointment,
        copay_cents: copayCents,
        currency: followUpRequest.data.appointment.currency ?? "USD",
      },
    },
    {
      provider: dependencies.paymentProvider,
      store: dependencies.store,
      now: dependencies.now,
      createPaymentQuoteId: dependencies.createPaymentQuoteId,
    },
  );

  if (quote.status === "unavailable" || !quote.payment_url) {
    return jsonResponse({ quote }, { status: 502 });
  }
  if (!isPayableQuote(quote)) {
    return jsonResponse(
      {
        quote,
        skipped_reason: "invoice_not_payable",
        dashboard_payload: createCopayStatusDashboardPayload(
          followUpRequest.data,
          quote,
        ),
      },
      { status: 200 },
    );
  }

  try {
    const result = await sendFollowUp(
      {
        ...followUpRequest.data,
        payment_quote: quote,
      },
      toSendFollowUpDependencies(dependencies),
    );
    const dashboardPayload = createCopayDashboardPayload(
      followUpRequest.data,
      quote,
      result,
    );
    return jsonResponse(
      { quote, result, dashboard_payload: dashboardPayload },
      { status: result.status === "failed" ? 502 : 200 },
    );
  } catch (error) {
    if (error instanceof FollowUpValidationError) {
      return jsonResponse(
        {
          error: "invalid_followup_request",
          message: error.message,
        },
        { status: 400 },
      );
    }

    throw error;
  }
}

function isPayableQuote(quote: PaymentQuote): boolean {
  return (
    quote.status === "link_created" &&
    quote.payment_status === "open" &&
    Boolean(quote.payment_url)
  );
}

function toSendFollowUpDependencies(
  dependencies: CopayFollowUpHttpDependencies,
): SendFollowUpDependencies {
  return {
    provider: dependencies.deliveryProvider,
    store: dependencies.store,
    now: dependencies.now,
    createResultId: dependencies.createResultId,
  };
}

function createCopayStatusDashboardPayload(
  request: FollowUpRequest,
  quote: PaymentQuote,
): CopayDashboardPayload {
  const status = billingStatusFromQuote(quote);
  return {
    event_type:
      status === "paid" ? "copay_invoice_paid" : "copay_invoice_updated",
    call_id: request.call_id,
    patient: {
      patient_id: request.patient_id,
      display_name: request.patient_display_name,
      preferred_contact_method: request.preferred_contact_method,
      recipient: request.recipient,
    },
    appointment: {
      appointment_id: request.appointment.appointment_id,
      provider_name: request.appointment.provider_name,
      location_name: request.appointment.location_name,
      start_at: request.appointment.start_at,
      start_display: request.appointment.start_display,
    },
    billing: {
      invoice_id: quote.payment_quote_id,
      invoice_type: "copay",
      amount_due_cents: quote.copay_cents,
      amount_paid_cents: quote.amount_paid_cents ?? 0,
      currency: quote.currency,
      status,
      payment_url: quote.payment_url,
      provider: quote.provider,
      provider_invoice_id: quote.provider_payment_id,
      provider_customer_id: quote.provider_customer_id,
      created_at: quote.created_at,
      paid_at: quote.paid_at,
    },
  };
}

function createCopayDashboardPayload(
  request: FollowUpRequest,
  quote: PaymentQuote,
  result: FollowUpResult,
): CopayDashboardPayload {
  return {
    event_type: "copay_invoice_sent",
    call_id: request.call_id,
    patient: {
      patient_id: request.patient_id,
      display_name: request.patient_display_name,
      preferred_contact_method: request.preferred_contact_method,
      recipient: request.recipient,
    },
    appointment: {
      appointment_id: request.appointment.appointment_id,
      provider_name: request.appointment.provider_name,
      location_name: request.appointment.location_name,
      start_at: request.appointment.start_at,
      start_display: request.appointment.start_display,
    },
    billing: {
      invoice_id: quote.payment_quote_id,
      invoice_type: "copay",
      amount_due_cents: quote.copay_cents,
      amount_paid_cents: quote.amount_paid_cents ?? 0,
      currency: quote.currency,
      status: billingStatusFromQuote(quote),
      payment_url: quote.payment_url,
      provider: quote.provider,
      provider_invoice_id: quote.provider_payment_id,
      provider_customer_id: quote.provider_customer_id,
      created_at: quote.created_at,
    },
    delivery: {
      result_id: result.result_id,
      channel: result.resolved_channel,
      status: result.status,
      provider: result.provider,
      provider_message_id: result.provider_message_id,
      idempotency_key: result.idempotency_key,
      sent_at: result.sent_at,
    },
  };
}

function billingStatusFromQuote(quote: PaymentQuote): BillingInvoiceStatus {
  if (quote.payment_status) {
    return quote.payment_status;
  }
  if (quote.status === "paid" || quote.status === "void") {
    return quote.status;
  }
  if (quote.status === "uncollectible") {
    return "uncollectible";
  }
  return quote.status === "link_created" ? "open" : "unavailable";
}

async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error: "invalid_json", message: "Request body must be valid JSON" },
        { status: 400 },
      ),
    };
  }
}

function jsonResponse(body: unknown, init: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}
