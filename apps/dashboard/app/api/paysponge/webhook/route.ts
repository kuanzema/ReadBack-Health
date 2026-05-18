import { NextResponse, type NextRequest } from "next/server";

import type { PaymentEvent, PaymentEventType } from "@readback/contracts";
import {
  WEBHOOK_SIGNATURE_HEADER,
  verifyWebhookSignature,
} from "@readback/paysponge";

import { applyEvent, isPaySpongeSignatureError } from "@/lib/paysponge";

export async function POST(request: NextRequest) {
  const secret = process.env.PAYSPONGE_WEBHOOK_SECRET;
  const rawBody = await request.text();
  const signature = request.headers.get(WEBHOOK_SIGNATURE_HEADER);

  if (secret) {
    // If a secret is configured, signature must match.
    try {
      verifyWebhookSignature({ rawBody, signatureHeader: signature, secret });
    } catch (err) {
      if (isPaySpongeSignatureError(err)) {
        return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
      }
      throw err;
    }
  } else {
    // No secret set — PaySponge per-link webhooks may not be signed. Log and
    // accept; URL secrecy via the random link id is the security model.
    console.warn("[paysponge/webhook] accepting event without signature verification (PAYSPONGE_WEBHOOK_SECRET unset)");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const event = toPaymentEvent(payload);
  if (!event) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  applyEvent(event);
  return new NextResponse(null, { status: 204 });
}

function toPaymentEvent(raw: unknown): PaymentEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const type = mapEventType(typeof obj.type === "string" ? obj.type : undefined);
  if (!type) return null;
  const providerQuoteId = pickString(
    obj.payment_link_id,
    obj.paymentLinkId,
    (obj.data as Record<string, unknown> | undefined)?.payment_link_id,
    (obj.data as Record<string, unknown> | undefined)?.id,
  );
  if (!providerQuoteId) return null;

  return {
    event_id: pickString(obj.id, obj.event_id) ?? `evt_${Date.now()}`,
    provider: "paysponge",
    provider_quote_id: providerQuoteId,
    type,
    amount_cents: pickNumber(obj.amount_cents, obj.amountCents) ?? amountFromDollars(obj.amount),
    currency: pickString(obj.currency) === "USD" ? "USD" : undefined,
    occurred_at:
      pickString(obj.occurred_at, obj.occurredAt, obj.created_at, obj.createdAt) ??
      new Date().toISOString(),
    raw,
  };
}

function mapEventType(t: string | undefined): PaymentEventType | null {
  if (!t) return null;
  if (t === "payment_link.paid" || t === "paid") return "paid";
  if (t === "payment_link.failed" || t === "failed") return "failed";
  if (t === "payment_link.expired" || t === "expired") return "expired";
  if (t === "payment_link.refunded" || t === "refunded") return "refunded";
  if (t === "payment_link.created" || t === "created") return "created";
  return null;
}

function pickString(...vals: unknown[]): string | undefined {
  for (const v of vals) {
    if (typeof v === "string" && v.length > 0) return v;
  }
  return undefined;
}

function pickNumber(...vals: unknown[]): number | undefined {
  for (const v of vals) {
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

function amountFromDollars(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100);
  if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return undefined;
}
