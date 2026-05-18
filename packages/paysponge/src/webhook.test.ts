import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { PaySpongeSignatureError } from "./errors";
import { verifyWebhookSignature } from "./webhook";

const SECRET = "whsec_demo";

function sign(body: string): string {
  return createHmac("sha256", SECRET).update(body).digest("hex");
}

describe("verifyWebhookSignature", () => {
  it("accepts a matching hex signature", () => {
    const body = `{"type":"payment_link.paid"}`;
    expect(() =>
      verifyWebhookSignature({
        rawBody: body,
        signatureHeader: sign(body),
        secret: SECRET,
      }),
    ).not.toThrow();
  });

  it("accepts a prefixed signature like 'sha256=…'", () => {
    const body = `{"x":1}`;
    expect(() =>
      verifyWebhookSignature({
        rawBody: body,
        signatureHeader: `sha256=${sign(body)}`,
        secret: SECRET,
      }),
    ).not.toThrow();
  });

  it("rejects a tampered body", () => {
    const body = `{"x":1}`;
    expect(() =>
      verifyWebhookSignature({
        rawBody: `${body}!`,
        signatureHeader: sign(body),
        secret: SECRET,
      }),
    ).toThrowError(PaySpongeSignatureError);
  });

  it("rejects a missing header", () => {
    expect(() =>
      verifyWebhookSignature({
        rawBody: "{}",
        signatureHeader: null,
        secret: SECRET,
      }),
    ).toThrowError(PaySpongeSignatureError);
  });
});
