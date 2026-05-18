import { createHmac, timingSafeEqual } from "node:crypto";
import {
  CopayDashboardPayloadSchema,
  type BillingInvoiceStatus,
  type CopayDashboardEventType,
  type CopayDashboardPayload,
  type FollowUpChannel,
  type FollowUpProvider,
} from "@readback/contracts";
import type { DeliveryProvider } from "./providers/types";
import type { FollowUpStore } from "./store/types";
import { renderPaymentConfirmationMessage } from "./templates";

export type StripeWebhookHandlerOptions = {
  secret?: string;
  processedWebhookIds?: Set<string>;
  deliveryProvider?: DeliveryProvider;
  store?: FollowUpStore;
  now?: () => Date;
  createResultId?: () => string;
};

export type StripeWebhookAck = {
  ok: true;
  duplicate: boolean;
  handled: boolean;
  event_id?: string;
  event_type?: string;
  dashboard_payload?: CopayDashboardPayload;
  confirmation_delivery?: PaymentConfirmationDeliveryResult;
};

type StripeEventRecord = Record<string, unknown>;

type PaymentConfirmationDeliveryResult = {
  result_id: string;
  channel: FollowUpChannel;
  status: "sent" | "failed" | "skipped";
  provider?: FollowUpProvider;
  provider_message_id?: string;
  idempotency_key: string;
  fallback_from_channel?: FollowUpChannel;
  sent_at?: string;
  error_code?: string;
  error_message?: string;
};

class StripeWebhookValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StripeWebhookValidationError";
  }
}

export async function handleStripeWebhookRequest(
  request: Request,
  options: StripeWebhookHandlerOptions = {},
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "method_not_allowed", message: "Use POST /webhooks/stripe" },
      405,
    );
  }

  const rawBody = await request.text();
  if (options.secret) {
    const verified = verifyStripeWebhookSignature({
      rawBody,
      signature: request.headers.get("stripe-signature"),
      secret: options.secret,
      now: options.now,
    });

    if (!verified) {
      return jsonResponse(
        { error: "invalid_signature", message: "Invalid Stripe signature" },
        401,
      );
    }
  }

  let payload: StripeEventRecord;
  try {
    const parsed = rawBody ? JSON.parse(rawBody) : {};
    payload = isRecord(parsed) ? parsed : {};
  } catch {
    return jsonResponse(
      { error: "invalid_json", message: "Webhook body must be valid JSON" },
      400,
    );
  }

  const eventId = readString(payload, "id");
  const eventType = readString(payload, "type");
  if (eventId && options.processedWebhookIds?.has(eventId)) {
    return jsonResponse(
      {
        ok: true,
        duplicate: true,
        handled: false,
        event_id: eventId,
        event_type: eventType,
      },
      200,
    );
  }

  try {
    const invoice = getInvoiceObject(payload);
    if (!invoice || !eventType?.startsWith("invoice.")) {
      return jsonResponse(
        {
          ok: true,
          duplicate: false,
          handled: false,
          event_id: eventId,
          event_type: eventType,
        },
        200,
      );
    }

    const metadata = readMetadata(invoice);
    if (!metadata.payment_quote_id) {
      return jsonResponse(
        {
          ok: true,
          duplicate: false,
          handled: false,
          event_id: eventId,
          event_type: eventType,
        },
        200,
      );
    }

    const dashboardPayload = createDashboardPayloadFromInvoice({
      eventType,
      eventCreated: readNumber(payload, "created"),
      invoice,
      metadata,
    });
    await updatePaymentQuoteFromDashboardPayload({
      store: options.store,
      dashboardPayload,
    });
    const confirmationDelivery = await maybeSendPaymentConfirmation({
      dashboardPayload,
      metadata,
      eventId,
      processedWebhookIds: options.processedWebhookIds,
      deliveryProvider: options.deliveryProvider,
      now: options.now,
      createResultId: options.createResultId,
    });
    const responseDashboardPayload =
      confirmationDelivery?.status === "sent"
        ? withConfirmationDelivery(dashboardPayload, confirmationDelivery)
        : dashboardPayload;
    const retryStatus = stripeRetryStatusForConfirmation(confirmationDelivery);
    if (retryStatus) {
      return jsonResponse(
        {
          ok: false,
          duplicate: false,
          handled: true,
          event_id: eventId,
          event_type: eventType,
          dashboard_payload: responseDashboardPayload,
          confirmation_delivery: confirmationDelivery,
        },
        retryStatus,
      );
    }

    options.processedWebhookIds?.add(eventId ?? `${eventType}:unknown`);
    return jsonResponse(
      {
        ok: true,
        duplicate: false,
        handled: true,
        event_id: eventId,
        event_type: eventType,
        dashboard_payload: responseDashboardPayload,
        confirmation_delivery: confirmationDelivery,
      },
      200,
    );
  } catch (error) {
    if (error instanceof StripeWebhookValidationError) {
      return jsonResponse(
        { error: "invalid_stripe_invoice", message: error.message },
        422,
      );
    }

    throw error;
  }
}

async function updatePaymentQuoteFromDashboardPayload(input: {
  store?: FollowUpStore;
  dashboardPayload: CopayDashboardPayload;
}): Promise<void> {
  const providerPaymentId = input.dashboardPayload.billing.provider_invoice_id;
  if (!providerPaymentId || !input.store?.updatePaymentQuoteByProviderPaymentId) {
    return;
  }

  const status = input.dashboardPayload.billing.status;
  await input.store.updatePaymentQuoteByProviderPaymentId(providerPaymentId, {
    status: paymentQuoteStatusFromBillingStatus(status),
    payment_status: status,
    payment_url: input.dashboardPayload.billing.payment_url,
    provider: input.dashboardPayload.billing.provider,
    provider_payment_id: providerPaymentId,
    provider_customer_id: input.dashboardPayload.billing.provider_customer_id,
    amount_paid_cents: input.dashboardPayload.billing.amount_paid_cents,
    paid_at: input.dashboardPayload.billing.paid_at,
  });
}

function paymentQuoteStatusFromBillingStatus(
  status: BillingInvoiceStatus,
): "link_created" | "paid" | "void" | "uncollectible" | "unavailable" {
  if (status === "open") {
    return "link_created";
  }
  if (status === "paid" || status === "void" || status === "uncollectible") {
    return status;
  }
  return "unavailable";
}

export function verifyStripeWebhookSignature(input: {
  rawBody: string;
  signature: string | null;
  secret: string;
  now?: () => Date;
  toleranceSeconds?: number;
}): boolean {
  if (!input.signature) {
    return false;
  }

  const parsed = parseStripeSignature(input.signature);
  if (!parsed.timestamp || parsed.signatures.length === 0) {
    return false;
  }

  const timestampSeconds = Number(parsed.timestamp);
  if (!Number.isFinite(timestampSeconds)) {
    return false;
  }

  const toleranceSeconds = input.toleranceSeconds ?? 300;
  const nowSeconds = Math.floor((input.now?.() ?? new Date()).getTime() / 1000);
  if (Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) {
    return false;
  }

  const expected = createHmac("sha256", input.secret)
    .update(`${parsed.timestamp}.${input.rawBody}`)
    .digest("hex");

  return parsed.signatures.some((signature) => safeEqual(signature, expected));
}

function createDashboardPayloadFromInvoice(input: {
  eventType: string;
  eventCreated?: number;
  invoice: StripeEventRecord;
  metadata: Record<string, string>;
}): CopayDashboardPayload {
  const invoiceStatus = mapStripeInvoiceStatus(input.invoice, input.eventType);
  const dashboardEventType = mapDashboardEventType(invoiceStatus);
  const paidAt = paidAtIso(input.invoice, input.eventCreated);
  const paymentUrl = readString(input.invoice, "hosted_invoice_url");
  const currency = readString(input.invoice, "currency")?.toUpperCase();
  if (currency !== "USD") {
    throw new StripeWebhookValidationError("Stripe copay invoice must be USD");
  }

  const payload: CopayDashboardPayload = {
    event_type: dashboardEventType,
    call_id: requiredMetadata(input.metadata, "call_id"),
    patient: {
      patient_id: requiredMetadata(input.metadata, "patient_id"),
      display_name: requiredMetadata(input.metadata, "patient_display_name"),
      preferred_contact_method: readContactChannel(input.metadata),
      recipient: {
        phone_e164: optionalMetadata(input.metadata, "patient_phone_e164"),
        email: optionalMetadata(input.metadata, "patient_email"),
      },
    },
    appointment: {
      appointment_id: requiredMetadata(input.metadata, "appointment_id"),
      provider_name: requiredMetadata(
        input.metadata,
        "appointment_provider_name",
      ),
      location_name: requiredMetadata(
        input.metadata,
        "appointment_location_name",
      ),
      start_at: requiredMetadata(input.metadata, "appointment_start_at"),
      start_display: requiredMetadata(
        input.metadata,
        "appointment_start_display",
      ),
    },
    billing: {
      invoice_id: requiredMetadata(input.metadata, "payment_quote_id"),
      invoice_type: "copay",
      amount_due_cents: requiredNumber(input.invoice, "amount_due"),
      amount_paid_cents: readNumber(input.invoice, "amount_paid") ?? 0,
      currency: "USD",
      status: invoiceStatus,
      payment_url: paymentUrl,
      provider: "stripe",
      provider_invoice_id: readString(input.invoice, "id"),
      provider_customer_id: readStripeId(input.invoice, "customer"),
      created_at: epochSecondsToIso(readNumber(input.invoice, "created")),
      paid_at: invoiceStatus === "paid" ? paidAt : undefined,
    },
  };

  const parsed = CopayDashboardPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new StripeWebhookValidationError(parsed.error.message);
  }

  return parsed.data;
}

async function maybeSendPaymentConfirmation(input: {
  dashboardPayload: CopayDashboardPayload;
  metadata: Record<string, string>;
  eventId?: string;
  processedWebhookIds?: Set<string>;
  deliveryProvider?: DeliveryProvider;
  now?: () => Date;
  createResultId?: () => string;
}): Promise<PaymentConfirmationDeliveryResult | undefined> {
  if (
    input.dashboardPayload.event_type !== "copay_invoice_paid" ||
    input.dashboardPayload.billing.status !== "paid"
  ) {
    return undefined;
  }

  const invoiceId = input.dashboardPayload.billing.provider_invoice_id;
  const idempotencyKey = `${
    invoiceId ?? input.eventId ?? input.dashboardPayload.billing.invoice_id
  }:payment_confirmation`;
  const confirmationDedupeKey = `payment_confirmation:${idempotencyKey}`;
  if (input.processedWebhookIds?.has(confirmationDedupeKey)) {
    return {
      result_id: createPaymentConfirmationResultId(input.createResultId),
      channel: input.dashboardPayload.patient.preferred_contact_method ?? "sms",
      status: "skipped",
      idempotency_key: idempotencyKey,
      error_code: "duplicate_payment_confirmation",
      error_message: "Payment confirmation already processed for this invoice",
    };
  }
  const channels = resolvePaymentConfirmationChannels(input.dashboardPayload);
  if (channels.length === 0) {
    return {
      result_id: createPaymentConfirmationResultId(input.createResultId),
      channel: input.dashboardPayload.patient.recipient?.email
        ? "email"
        : "sms",
      status: "skipped",
      idempotency_key: idempotencyKey,
      error_code: "missing_contact_channel",
      error_message:
        "Payment confirmation requires a selected contact channel with matching contact details",
    };
  }

  if (!input.deliveryProvider) {
    return {
      result_id: createPaymentConfirmationResultId(input.createResultId),
      channel: channels[0] ?? "sms",
      status: "skipped",
      idempotency_key: idempotencyKey,
      error_code: "missing_delivery_provider",
      error_message: "Payment confirmation delivery provider is not configured",
    };
  }

  let lastFailure: PaymentConfirmationDeliveryResult | undefined;
  const preferredChannel = channels[0];
  for (const channel of channels) {
    const delivery = await sendPaymentConfirmationOnChannel({
      dashboardPayload: input.dashboardPayload,
      metadata: input.metadata,
      deliveryProvider: input.deliveryProvider,
      channel,
      idempotencyKey,
      now: input.now,
      createResultId: input.createResultId,
      fallbackFromChannel:
        channel !== preferredChannel ? preferredChannel : undefined,
    });

    if (delivery.status === "sent") {
      input.processedWebhookIds?.add(confirmationDedupeKey);
      return delivery;
    }

    lastFailure = delivery;
  }

  return lastFailure;
}

async function sendPaymentConfirmationOnChannel(input: {
  dashboardPayload: CopayDashboardPayload;
  metadata: Record<string, string>;
  deliveryProvider: DeliveryProvider;
  channel: FollowUpChannel;
  idempotencyKey: string;
  now?: () => Date;
  createResultId?: () => string;
  fallbackFromChannel?: FollowUpChannel;
}): Promise<PaymentConfirmationDeliveryResult> {
  const message = renderPaymentConfirmationMessage(
    {
      patient_display_name: input.dashboardPayload.patient.display_name,
      clinic_name: optionalMetadata(input.metadata, "clinic_name"),
      provider_name: input.dashboardPayload.appointment.provider_name,
      start_display: input.dashboardPayload.appointment.start_display,
      amount_paid_cents: input.dashboardPayload.billing.amount_paid_cents,
      payment_url: input.dashboardPayload.billing.payment_url,
      language: readLanguage(input.metadata),
    },
    input.channel,
  );
  const providerName =
    input.deliveryProvider.providerForChannel?.(input.channel) ??
    input.deliveryProvider.name;
  const createdAt = (input.now?.() ?? new Date()).toISOString();

  try {
    const delivery =
      input.channel === "sms"
        ? await input.deliveryProvider.sendSms({
            to_number:
              input.dashboardPayload.patient.recipient?.phone_e164 ?? "",
            message,
            idempotency_key: input.idempotencyKey,
          })
        : await input.deliveryProvider.sendEmail({
            to_email: input.dashboardPayload.patient.recipient?.email ?? "",
            message,
            idempotency_key: input.idempotencyKey,
          });

    return {
      result_id: createPaymentConfirmationResultId(input.createResultId),
      channel: input.channel,
      status: "sent",
      provider: delivery.provider,
      provider_message_id: delivery.provider_message_id,
      idempotency_key: input.idempotencyKey,
      fallback_from_channel: input.fallbackFromChannel,
      sent_at: createdAt,
    };
  } catch (error) {
    return {
      result_id: createPaymentConfirmationResultId(input.createResultId),
      channel: input.channel,
      status: "failed",
      provider: providerName,
      idempotency_key: input.idempotencyKey,
      fallback_from_channel: input.fallbackFromChannel,
      error_code: "provider_error",
      error_message:
        error instanceof Error ? error.message : "Payment confirmation failed",
    };
  }
}

function withConfirmationDelivery(
  dashboardPayload: CopayDashboardPayload,
  delivery: PaymentConfirmationDeliveryResult,
): CopayDashboardPayload {
  const payload: CopayDashboardPayload = {
    ...dashboardPayload,
    delivery: {
      result_id: delivery.result_id,
      channel: delivery.channel,
      status: "sent",
      provider: delivery.provider ?? "mock",
      provider_message_id: delivery.provider_message_id,
      idempotency_key: delivery.idempotency_key,
      sent_at: delivery.sent_at,
    },
  };
  const parsed = CopayDashboardPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new StripeWebhookValidationError(parsed.error.message);
  }
  return parsed.data;
}

function resolvePaymentConfirmationChannels(
  payload: CopayDashboardPayload,
): FollowUpChannel[] {
  const channel = payload.patient.preferred_contact_method;
  const recipient = payload.patient.recipient;

  const channels: FollowUpChannel[] = [];
  const addChannel = (candidate: FollowUpChannel): void => {
    if (channels.includes(candidate)) {
      return;
    }
    if (candidate === "sms" && recipient?.phone_e164) {
      channels.push("sms");
    }
    if (candidate === "email" && recipient?.email) {
      channels.push("email");
    }
  };

  if (channel) {
    addChannel(channel);
    addChannel(channel === "sms" ? "email" : "sms");
  } else {
    addChannel("sms");
    addChannel("email");
  }

  return channels;
}

function stripeRetryStatusForConfirmation(
  delivery: PaymentConfirmationDeliveryResult | undefined,
): number | undefined {
  return delivery?.status === "failed" && delivery.error_code === "provider_error"
    ? 503
    : undefined;
}

function readContactChannel(
  metadata: Record<string, string>,
): FollowUpChannel | undefined {
  const channel = metadata.contact_channel;
  return channel === "sms" || channel === "email" ? channel : undefined;
}

function readLanguage(
  metadata: Record<string, string>,
): "en" | "zh-CN" {
  return metadata.language === "zh-CN" ? "zh-CN" : "en";
}

function createPaymentConfirmationResultId(
  createResultId?: () => string,
): string {
  return createResultId?.() ?? `pcr_${Date.now()}`;
}

function mapStripeInvoiceStatus(
  invoice: StripeEventRecord,
  eventType: string,
): BillingInvoiceStatus {
  const status = readString(invoice, "status");
  if (
    eventType === "invoice.paid" ||
    eventType === "invoice.payment_succeeded" ||
    status === "paid"
  ) {
    return "paid";
  }
  if (eventType === "invoice.voided" || status === "void") {
    return "void";
  }
  if (
    eventType === "invoice.marked_uncollectible" ||
    status === "uncollectible"
  ) {
    return "uncollectible";
  }
  if (status === "open" || eventType === "invoice.payment_failed") {
    return "open";
  }
  return "unavailable";
}

function mapDashboardEventType(
  status: BillingInvoiceStatus,
): CopayDashboardEventType {
  return status === "paid" ? "copay_invoice_paid" : "copay_invoice_updated";
}

function getInvoiceObject(payload: StripeEventRecord): StripeEventRecord | null {
  const data = payload.data;
  if (!isRecord(data)) {
    return null;
  }
  const object = data.object;
  return isRecord(object) ? object : null;
}

function readMetadata(invoice: StripeEventRecord): Record<string, string> {
  const metadata = invoice.metadata;
  if (!isRecord(metadata)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(metadata).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

function requiredMetadata(
  metadata: Record<string, string>,
  key: string,
): string {
  const value = metadata[key];
  if (!value) {
    throw new StripeWebhookValidationError(
      `Missing Stripe invoice metadata: ${key}`,
    );
  }
  return value;
}

function optionalMetadata(
  metadata: Record<string, string>,
  key: string,
): string | undefined {
  return metadata[key] || undefined;
}

function readString(
  record: StripeEventRecord,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" && value ? value : undefined;
}

function readNumber(
  record: StripeEventRecord,
  key: string,
): number | undefined {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function requiredNumber(record: StripeEventRecord, key: string): number {
  const value = readNumber(record, key);
  if (value === undefined) {
    throw new StripeWebhookValidationError(
      `Missing Stripe invoice field: ${key}`,
    );
  }
  return value;
}

function readStripeId(
  record: StripeEventRecord,
  key: string,
): string | undefined {
  const value = record[key];
  if (typeof value === "string" && value) {
    return value;
  }
  if (isRecord(value)) {
    return readString(value, "id");
  }
  return undefined;
}

function paidAtIso(
  invoice: StripeEventRecord,
  eventCreated?: number,
): string | undefined {
  const statusTransitions = invoice.status_transitions;
  const paidAt =
    isRecord(statusTransitions) && readNumber(statusTransitions, "paid_at");
  return epochSecondsToIso(paidAt || eventCreated);
}

function epochSecondsToIso(value: number | undefined): string | undefined {
  return value ? new Date(value * 1000).toISOString() : undefined;
}

function parseStripeSignature(signature: string): {
  timestamp?: string;
  signatures: string[];
} {
  const parts = signature.split(",");
  let timestamp: string | undefined;
  const signatures: string[] = [];

  for (const part of parts) {
    const [key, value] = part.split("=", 2);
    if (key === "t") {
      timestamp = value;
    } else if (key === "v1" && value) {
      signatures.push(value);
    }
  }

  return { timestamp, signatures };
}

function isRecord(value: unknown): value is StripeEventRecord {
  return typeof value === "object" && value !== null;
}

function safeEqual(a: string, b: string): boolean {
  const aBuffer = Buffer.from(a);
  const bBuffer = Buffer.from(b);
  return aBuffer.length === bBuffer.length && timingSafeEqual(aBuffer, bBuffer);
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
