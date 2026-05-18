import { describe, expect, it } from "vitest";

import sentResult from "../../../../packages/contracts/examples/followup-result.sent.json";
import paymentQuote from "../../../../packages/contracts/examples/payment-quote.link-created.json";
import { FollowUpResultSchema, PaymentQuoteSchema } from "@readback/contracts";
import { MemoryFollowUpStore } from "./memory";

describe("MemoryFollowUpStore", () => {
  it("claims an idempotency key once", async () => {
    const store = new MemoryFollowUpStore();
    const first = await store.claimIdempotencyKey("call:sms:appt:appointment_confirmed");
    const second = await store.claimIdempotencyKey("call:sms:appt:appointment_confirmed");

    expect(first).toEqual({ claimed: true });
    expect(second).toEqual({ claimed: false, existingResult: undefined });
  });

  it("returns the saved result when a duplicate key is claimed", async () => {
    const store = new MemoryFollowUpStore();
    const result = FollowUpResultSchema.parse(sentResult);

    await store.claimIdempotencyKey(result.idempotency_key);
    await store.saveFollowUpResult(result);

    await expect(store.claimIdempotencyKey(result.idempotency_key)).resolves.toEqual({
      claimed: false,
      existingResult: result,
    });
  });

  it("stores payment quotes under their own idempotency keys", async () => {
    const store = new MemoryFollowUpStore();
    const quote = PaymentQuoteSchema.parse(paymentQuote);
    const key = "pat_emily_carter:appt_123:copay:2500:USD";

    await expect(store.claimPaymentQuoteKey(key)).resolves.toEqual({
      claimed: true,
    });
    await store.savePaymentQuote(key, quote);

    await expect(store.claimPaymentQuoteKey(key)).resolves.toEqual({
      claimed: false,
      existingQuote: quote,
    });
    await expect(store.getPaymentQuoteByKey(key)).resolves.toEqual(quote);
  });
});
