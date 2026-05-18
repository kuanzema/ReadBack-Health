import { createHmac, timingSafeEqual } from "node:crypto";

import { PaySpongeSignatureError } from "./errors";

export const WEBHOOK_SIGNATURE_HEADER = "x-paysponge-signature";

export interface VerifyWebhookOptions {
  rawBody: string | Buffer;
  signatureHeader: string | null | undefined;
  secret: string;
}

export function verifyWebhookSignature(opts: VerifyWebhookOptions): void {
  if (!opts.secret) throw new PaySpongeSignatureError("PaySponge webhook secret not configured");
  if (!opts.signatureHeader) throw new PaySpongeSignatureError("Missing PaySponge signature header");
  const provided = parseSignatureHeader(opts.signatureHeader);
  const expected = createHmac("sha256", opts.secret).update(opts.rawBody).digest("hex");
  const providedBuf = Buffer.from(provided, "hex");
  const expectedBuf = Buffer.from(expected, "hex");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    throw new PaySpongeSignatureError();
  }
}

function parseSignatureHeader(header: string): string {
  const trimmed = header.trim();
  const eq = trimmed.indexOf("=");
  if (eq > 0 && eq < 12) return trimmed.slice(eq + 1);
  return trimmed;
}
