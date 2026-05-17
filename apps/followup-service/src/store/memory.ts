import type { FollowUpResult } from "@readback/contracts";
import type { FollowUpStore, IdempotencyClaim } from "./types";

export class MemoryFollowUpStore implements FollowUpStore {
  private readonly claimedKeys = new Set<string>();
  private readonly resultsByKey = new Map<string, FollowUpResult>();

  async claimIdempotencyKey(idempotencyKey: string): Promise<IdempotencyClaim> {
    if (this.claimedKeys.has(idempotencyKey)) {
      return {
        claimed: false,
        existingResult: this.resultsByKey.get(idempotencyKey),
      };
    }

    this.claimedKeys.add(idempotencyKey);
    return { claimed: true };
  }

  async saveFollowUpResult(result: FollowUpResult): Promise<void> {
    this.resultsByKey.set(result.idempotency_key, result);
  }

  async getFollowUpResultByKey(
    idempotencyKey: string,
  ): Promise<FollowUpResult | undefined> {
    return this.resultsByKey.get(idempotencyKey);
  }
}
