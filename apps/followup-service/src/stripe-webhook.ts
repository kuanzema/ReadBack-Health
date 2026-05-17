import { createHmac, timingSafeEqual } from "node:crypto";
import {
  CopayDashboardPayloadSchema,
  type BillingInvoiceStatus,
  type CopayDashboardEventType,
  type CopayDashboardPayload,
} from "@readback/contracts";

export type StripeWebhookHandlerOptions = {
  secret?: string;
  processedWebhookIds?: Set<string>;
  now?: () => Date;
};

export type StripeWebhookAck = {
  ok: true;
  duplicate: boolean;
  handled: boolean;
  event_id?: string;
  event_type?: string;
  dashboard_payload?: CopayDashboardPayload;
};

type StripeEventRecord = Record<string, unknown>;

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

    options.processedWebhookIds?.add(eventId ?? `${eventType}:unknown`);
    return jsonResponse(
      {
        ok: true,
        duplicate: false,
        handled: true,
        event_id: eventId,
        event_type: eventType,
        dashboard_payload: dashboardPayload,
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
