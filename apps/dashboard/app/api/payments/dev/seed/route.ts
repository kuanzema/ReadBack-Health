import { NextResponse, type NextRequest } from "next/server";

import { PaymentQuoteSchema } from "@readback/contracts";

import { saveQuote } from "@/lib/paysponge";

// Dev-only: lets us inject a known PaymentQuote (e.g. one minted by hand
// in the PaySponge wallet UI) so the iOS app + follow-up service can
// reference it without needing the dashboard to mint via REST.
export async function POST(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = PaymentQuoteSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const quote = saveQuote(parsed.data);
  return NextResponse.json(quote, { status: 201 });
}
