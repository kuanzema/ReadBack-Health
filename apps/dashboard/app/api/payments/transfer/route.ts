import { NextResponse, type NextRequest } from "next/server";

import type { PaymentDepositAddress, PaymentEvent } from "@readback/contracts";

import { applyEvent, getQuote, isMissingEnvError } from "@/lib/paysponge";
import { PaySpongeMcpError, paySpongeTransfer } from "@/lib/paysponge-mcp";

export const runtime = "nodejs";

interface Body {
  payment_quote_id?: unknown;
  chain?: unknown;
}

// Real wallet-to-wallet transfer: takes a quote, picks the right deposit
// address from `quote.deposit_addresses`, drives the patient wallet's
// PaySponge MCP endpoint to send USDC on-chain to the hospital wallet, and
// emits a `payment_link.paid` event into our local store so the iOS UI flips
// to paid. Returns the updated quote + tx signature.
export async function POST(request: NextRequest) {
  let body: Body = {};
  try {
    body = (await request.json()) as Body;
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
    return NextResponse.json({ error: "missing_provider_quote_id" }, { status: 422 });
  }

  const preferredChain = parseChain(body.chain) ?? "solana";
  const deposit = pickDeposit(quote.deposit_addresses, preferredChain);
  if (!deposit) {
    return NextResponse.json(
      {
        error: "no_deposit_address",
        message: "Quote has no deposit_addresses[] to transfer to.",
      },
      { status: 422 },
    );
  }

  const amount = (quote.copay_cents / 100).toString();

  try {
    const result = await paySpongeTransfer({
      chain: deposit.chain,
      to: deposit.address,
      amount,
      token: "USDC",
    });

    const event: PaymentEvent = {
      event_id: `evt_transfer_${Date.now()}`,
      provider: "paysponge",
      provider_quote_id: quote.provider_quote_id,
      payment_quote_id: quote.payment_quote_id,
      type: "paid",
      amount_cents: quote.copay_cents,
      currency: "USD",
      occurred_at: new Date().toISOString(),
      raw: {
        source: "paysponge-mcp-transfer",
        chain: deposit.chain,
        to: deposit.address,
        amount,
        txSignature: result.txSignature,
        responseText: result.text,
      },
    };
    const updated = applyEvent(event);

    return NextResponse.json(
      {
        quote: updated ?? quote,
        transfer: {
          chain: deposit.chain,
          to: deposit.address,
          amount,
          txSignature: result.txSignature,
          message: result.text,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    if (isMissingEnvError(err)) {
      return NextResponse.json(
        { error: "missing_env", envVar: err.envVar },
        { status: 503 },
      );
    }
    if (err instanceof PaySpongeMcpError) {
      return NextResponse.json(
        { error: "paysponge_transfer_failed", message: err.message },
        { status: 502 },
      );
    }
    throw err;
  }
}

const ALLOWED_CHAINS = [
  "solana",
  "base",
  "tempo",
  "ethereum",
  "arbitrum-one",
  "polygon",
  "monad",
] as const;
type AllowedChain = (typeof ALLOWED_CHAINS)[number];

function parseChain(input: unknown): AllowedChain | undefined {
  if (typeof input !== "string") return undefined;
  return (ALLOWED_CHAINS as readonly string[]).includes(input)
    ? (input as AllowedChain)
    : undefined;
}

function pickDeposit(
  addresses: PaymentDepositAddress[] | undefined,
  preferred: AllowedChain,
): { chain: AllowedChain; address: string } | null {
  if (!addresses || addresses.length === 0) return null;
  const match = addresses.find((a) => a.chain === preferred);
  if (match && (ALLOWED_CHAINS as readonly string[]).includes(match.chain)) {
    return { chain: match.chain as AllowedChain, address: match.address };
  }
  // Fall back to first chain that we support.
  for (const a of addresses) {
    if ((ALLOWED_CHAINS as readonly string[]).includes(a.chain)) {
      return { chain: a.chain as AllowedChain, address: a.address };
    }
  }
  return null;
}
