import type { FollowUpResult } from "@readback/contracts";

export type IdempotencyClaim =
  | { claimed: true }
  | { claimed: false; existingResult?: FollowUpResult };

export type FollowUpStore = {
  claimIdempotencyKey(idempotencyKey: string): Promise<IdempotencyClaim>;
  saveFollowUpResult(result: FollowUpResult): Promise<void>;
  getFollowUpResultByKey(
    idempotencyKey: string,
  ): Promise<FollowUpResult | undefined>;
};
