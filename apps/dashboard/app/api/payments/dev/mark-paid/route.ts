import { NextResponse, type NextRequest } from "next/server";

import type { PaymentEvent } from "@readback/contracts";

import { applyEvent, getQuote } from "@/lib/paysponge";

// Dev-only: simulates a successful payment by emitting a synthetic
// `payment_link.paid` event against an existing quote. Used by the iOS demo
// flow so the patient surface can be exercised end-to-end without needing
// a third-party wallet on the device, real USDC, or a funded agent wallet.
// Real payments will fire the same applyEvent path via the public webhook.
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let body: { payment_quote_id?: unknown } = {};
  try {
    body = (await request.json()) as { payment_quote_id?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const paymentQuoteId =
    typeof body.payment_quote_id === "string" ? body.payment_quote_id : "";
  if (!paymentQuoteId) {
    return NextResponse.json(
      { error: "validation", message: "payment_quote_id is required" },
      { status: 400 },
    );
  }

  const quote = getQuote(paymentQuoteId);
  if (!quote) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  if (!quote.provider_quote_id) {
    return NextResponse.json(
      { error: "missing_provider_quote_id" },
      { status: 422 },
    );
  }

  const event: PaymentEvent = {
    event_id: `evt_dev_${Date.now()}`,
    provider: "paysponge",
    provider_quote_id: quote.provider_quote_id,
    payment_quote_id: quote.payment_quote_id,
    type: "paid",
    amount_cents: quote.copay_cents,
    currency: "USD",
    occurred_at: new Date().toISOString(),
    raw: { source: "dev-mark-paid" },
  };

  const updated = applyEvent(event);
  return NextResponse.json(updated ?? quote, { status: 200 });
}
