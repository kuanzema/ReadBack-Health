import { describe, expect, it } from "vitest";

import sentResult from "../../../../packages/contracts/examples/followup-result.sent.json";
import { FollowUpResultSchema } from "@readback/contracts";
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
});
