import type { FollowUpResult, PaymentQuote } from "@readback/contracts";

export type IdempotencyClaim =
  | { claimed: true }
  | { claimed: false; existingResult?: FollowUpResult };

export type PaymentQuoteClaim =
  | { claimed: true }
  | { claimed: false; existingQuote?: PaymentQuote };

export type FollowUpStore = {
  claimIdempotencyKey(idempotencyKey: string): Promise<IdempotencyClaim>;
  saveFollowUpResult(result: FollowUpResult): Promise<void>;
  getFollowUpResultByKey(
    idempotencyKey: string,
  ): Promise<FollowUpResult | undefined>;
  claimPaymentQuoteKey(idempotencyKey: string): Promise<PaymentQuoteClaim>;
  savePaymentQuote(
    idempotencyKey: string,
    quote: PaymentQuote,
  ): Promise<void>;
  getPaymentQuoteByKey(
    idempotencyKey: string,
  ): Promise<PaymentQuote | undefined>;
  updatePaymentQuoteByProviderPaymentId?(
    providerPaymentId: string,
    patch: Partial<PaymentQuote>,
  ): Promise<PaymentQuote | undefined>;
};
