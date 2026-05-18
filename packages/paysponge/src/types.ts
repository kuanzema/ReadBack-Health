export type PaySpongeNetwork = "base" | "solana" | "tempo" | "ethereum" | "polygon";

export interface CreatePaymentLinkInput {
  amountCents: number;
  currency?: "USD";
  description?: string;
  callbackUrl?: string;
  expiresInMinutes?: number;
  metadata?: Record<string, string>;
}

export interface PaySpongePaymentLink {
  id: string;
  amountCents: number;
  currency: "USD";
  status: "open" | "paid" | "expired" | "failed" | "refunded";
  shareUrl: string;
  x402Url?: string;
  mppUrl?: string;
  expiresAt?: string;
  createdAt?: string;
  paidAt?: string;
  metadata?: Record<string, string>;
}

export interface PaySpongeEvent {
  id: string;
  type: "payment_link.created" | "payment_link.paid" | "payment_link.failed" | "payment_link.expired" | "payment_link.refunded";
  paymentLinkId: string;
  amountCents?: number;
  currency?: "USD";
  occurredAt: string;
  raw?: unknown;
}

export interface ListEventsInput {
  after?: number | string;
  limit?: number;
}

export interface ListEventsResult {
  events: PaySpongeEvent[];
  nextCursor: string | null;
}
