import type {
  BillingInvoiceStatus,
  FollowUpChannel,
  FollowUpLanguage,
  PaymentProvider as PaymentProviderName,
  PaymentQuoteRequest,
} from "@readback/contracts";

export type CreateCopayInvoiceInput = {
  payment_quote_id: string;
  call_id?: string;
  patient_id: string;
  patient_display_name: string;
  contact_channel?: FollowUpChannel;
  language?: FollowUpLanguage;
  recipient: PaymentQuoteRequest["recipient"];
  clinic?: PaymentQuoteRequest["clinic"];
  appointment: PaymentQuoteRequest["appointment"];
  description: string;
  idempotency_key: string;
};

export type CreateCopayInvoiceResult = {
  provider: PaymentProviderName;
  provider_payment_id?: string;
  provider_customer_id?: string;
  payment_url?: string;
};

export type CopayInvoiceStatus = {
  provider: PaymentProviderName;
  provider_payment_id: string;
  provider_customer_id?: string;
  status: BillingInvoiceStatus;
  amount_due_cents: number;
  amount_paid_cents: number;
  amount_remaining_cents: number;
  payment_url?: string;
  paid_at?: string;
};

export type PaymentProvider = {
  name: PaymentProviderName;
  createCopayInvoice(
    input: CreateCopayInvoiceInput,
  ): Promise<CreateCopayInvoiceResult>;
  retrieveCopayInvoice?(
    providerPaymentId: string,
  ): Promise<CopayInvoiceStatus>;
};
