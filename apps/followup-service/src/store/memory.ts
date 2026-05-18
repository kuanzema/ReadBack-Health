import type { FollowUpResult, PaymentQuote } from "@readback/contracts";
import type {
  FollowUpStore,
  IdempotencyClaim,
  PaymentQuoteClaim,
} from "./types";

export class MemoryFollowUpStore implements FollowUpStore {
  private readonly claimedKeys = new Set<string>();
  private readonly resultsByKey = new Map<string, FollowUpResult>();
  private readonly claimedPaymentQuoteKeys = new Set<string>();
  private readonly paymentQuotesByKey = new Map<string, PaymentQuote>();
  private readonly paymentQuoteKeysByProviderPaymentId = new Map<string, string>();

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

  async claimPaymentQuoteKey(
    idempotencyKey: string,
  ): Promise<PaymentQuoteClaim> {
    if (this.claimedPaymentQuoteKeys.has(idempotencyKey)) {
      return {
        claimed: false,
        existingQuote: this.paymentQuotesByKey.get(idempotencyKey),
      };
    }

    this.claimedPaymentQuoteKeys.add(idempotencyKey);
    return { claimed: true };
  }

  async savePaymentQuote(
    idempotencyKey: string,
    quote: PaymentQuote,
  ): Promise<void> {
    this.paymentQuotesByKey.set(idempotencyKey, quote);
    if (quote.provider_payment_id) {
      this.paymentQuoteKeysByProviderPaymentId.set(
        quote.provider_payment_id,
        idempotencyKey,
      );
    }
  }

  async getPaymentQuoteByKey(
    idempotencyKey: string,
  ): Promise<PaymentQuote | undefined> {
    return this.paymentQuotesByKey.get(idempotencyKey);
  }

  async updatePaymentQuoteByProviderPaymentId(
    providerPaymentId: string,
    patch: Partial<PaymentQuote>,
  ): Promise<PaymentQuote | undefined> {
    const idempotencyKey =
      this.paymentQuoteKeysByProviderPaymentId.get(providerPaymentId);
    if (!idempotencyKey) {
      return undefined;
    }

    const existing = this.paymentQuotesByKey.get(idempotencyKey);
    if (!existing) {
      return undefined;
    }

    const updated = { ...existing, ...patch };
    await this.savePaymentQuote(idempotencyKey, updated);
    return updated;
  }
}
