import { NextResponse, type NextRequest } from "next/server";

import { PaymentQuoteCreateRequestSchema } from "@readback/contracts";

import {
  createCopayLink,
  findQuoteByAppointmentId,
  isMissingEnvError,
  isPaySpongeRequestError,
  saveQuote,
} from "@/lib/paysponge";

export async function POST(request: NextRequest) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = PaymentQuoteCreateRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation", issues: parsed.error.flatten() },
      { status: 400 },
    );
  }

  // If a quote has already been seeded for this appointment (e.g. via the
  // dev seed route, using a payment link minted by hand in the PaySponge
  // wallet UI), return it instead of minting a new one. This is the demo
  // path while we don't have the merchant create-link REST endpoint.
  const existing = findQuoteByAppointmentId(parsed.data.appointment_id);
  if (existing) {
    return NextResponse.json(existing, { status: 200 });
  }

  try {
    const quote = await createCopayLink(parsed.data);
    saveQuote(quote);
    return NextResponse.json(quote, { status: 201 });
  } catch (err) {
    if (isMissingEnvError(err)) {
      return NextResponse.json(
        { error: "missing_env", envVar: err.envVar },
        { status: 503 },
      );
    }
    if (isPaySpongeRequestError(err)) {
      return NextResponse.json(
        { error: "paysponge_error", message: err.message, status: err.status, body: err.body },
        { status: err.status >= 400 && err.status < 600 ? err.status : 502 },
      );
    }
    throw err;
  }
}
