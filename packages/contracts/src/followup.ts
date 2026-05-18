import { z } from "zod";

export const FollowUpChannelSchema = z.enum(["sms", "email"]);
export const FollowUpReasonSchema = z.enum(["appointment_confirmed"]);
export const FollowUpLanguageSchema = z.enum(["en", "zh-CN"]);
export const FollowUpStatusSchema = z.enum([
  "pending",
  "sent",
  "failed",
  "skipped_duplicate",
]);
export const FollowUpProviderSchema = z.enum(["mock", "agentphone", "agentmail"]);

// Unified payment provider enum: legacy "mock", "stripe" (invoice-based copay),
// and "paysponge" (wallet-to-wallet on-chain copay).
export const PaymentProviderSchema = z.enum(["mock", "stripe", "paysponge"]);

export const BillingInvoiceStatusSchema = z.enum([
  "open",
  "paid",
  "void",
  "uncollectible",
  "unavailable",
]);
export const CopayDashboardEventTypeSchema = z.enum([
  "copay_invoice_sent",
  "copay_invoice_paid",
  "copay_invoice_updated",
]);

// Union of statuses produced by both Stripe (void/uncollectible) and PaySponge
// (refunded/expired/failed). Consumers should treat unknown values as
// terminal-but-undefined and never enumerate beyond what they understand.
export const PaymentQuoteStatusSchema = z.enum([
  "estimated",
  "unavailable",
  "link_created",
  "paid",
  "void",
  "uncollectible",
  "refunded",
  "expired",
  "failed",
]);

// PaySponge-specific: the chains the patient wallet can transfer USDC on.
export const PaymentChainSchema = z.enum([
  "solana",
  "base",
  "ethereum",
  "polygon",
  "tempo",
]);

// PaySponge-specific: a per-chain deposit address attached to a payment quote
// so the dashboard knows which on-chain address to send USDC to when the iOS
// "Pay copay" button triggers a real wallet-to-wallet transfer.
export const PaymentDepositAddressSchema = z.object({
  chain: PaymentChainSchema,
  address: z.string().min(1),
  token_mint: z.string().min(1).optional(),
  token_decimals: z.number().int().nonnegative().optional(),
  label: z.string().min(1).optional(),
});

export const FollowUpRecipientSchema = z.object({
  phone_e164: z.string().regex(/^\+[1-9]\d{1,14}$/).optional(),
  email: z.string().email().optional(),
});

export const FollowUpClinicSchema = z.object({
  name: z.string().min(1),
  arrival_minutes_early: z.number().int().nonnegative().optional(),
});

export const FollowUpAppointmentSchema = z.object({
  appointment_id: z.string().min(1),
  provider_name: z.string().min(1),
  location_name: z.string().min(1),
  start_at: z.string().datetime({ offset: true }),
  start_display: z.string().min(1),
  copay_cents: z.number().int().nonnegative().optional(),
  currency: z.literal("USD").optional(),
});

// PaymentQuote carries provider-specific fields from both Stripe (invoice
// flow) and PaySponge (wallet flow). The provider tag tells you which subset
// to read; all provider-specific fields are optional.
export const PaymentQuoteSchema = z
  .object({
    payment_quote_id: z.string().min(1),
    patient_id: z.string().min(1),
    appointment_id: z.string().min(1),
    copay_cents: z.number().int().nonnegative(),
    currency: z.literal("USD"),
    status: PaymentQuoteStatusSchema,
    payment_url: z.string().url().optional(),
    provider: PaymentProviderSchema.optional(),
    // Stripe invoice provider fields
    provider_payment_id: z.string().min(1).optional(),
    provider_customer_id: z.string().min(1).optional(),
    payment_status: BillingInvoiceStatusSchema.optional(),
    amount_paid_cents: z.number().int().nonnegative().optional(),
    error_code: z.string().min(1).optional(),
    error_message: z.string().min(1).optional(),
    // PaySponge wallet provider fields
    provider_quote_id: z.string().min(1).optional(),
    provider_x402_url: z.string().url().optional(),
    provider_mpp_url: z.string().url().optional(),
    deposit_addresses: z.array(PaymentDepositAddressSchema).optional(),
    expires_at: z.string().datetime({ offset: true }).optional(),
    // Shared timestamps
    created_at: z.string().datetime({ offset: true }).optional(),
    paid_at: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((quote, ctx) => {
    if (quote.status === "link_created" && !quote.payment_url) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payment_url"],
        message: "A link_created payment quote requires payment_url",
      });
    }
  });

// Stripe-side: dashboard's request shape for minting a copay invoice from the
// follow-up flow. Used by the Stripe billing code path.
export const PaymentQuoteRequestSchema = z
  .object({
    call_id: z.string().min(1).optional(),
    patient_id: z.string().min(1),
    patient_display_name: z.string().min(1),
    contact_channel: FollowUpChannelSchema.optional(),
    language: FollowUpLanguageSchema.optional(),
    recipient: FollowUpRecipientSchema,
    clinic: FollowUpClinicSchema.optional(),
    appointment: FollowUpAppointmentSchema.extend({
      copay_cents: z.number().int().positive(),
      currency: z.literal("USD"),
    }),
    description: z.string().min(1).optional(),
  })
  .superRefine((request, ctx) => {
    if (!request.recipient.phone_e164 && !request.recipient.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recipient"],
        message: "Payment quote requires at least one recipient contact method",
      });
    }
  });

// PaySponge-side: dashboard's request shape for minting a wallet payment link
// from the iOS app. Lean — just the appointment + amount; the dashboard
// derives the rest (callback URL, deposit address, etc.).
export const PaymentQuoteCreateRequestSchema = z.object({
  patient_id: z.string().min(1),
  appointment_id: z.string().min(1),
  copay_cents: z.number().int().positive(),
  currency: z.literal("USD").optional(),
  description: z.string().min(1).optional(),
  callback_url: z.string().url().optional(),
  expires_in_minutes: z.number().int().positive().optional(),
});

// PaySponge webhook event normalized for our store.
export const PaymentEventTypeSchema = z.enum([
  "created",
  "paid",
  "failed",
  "expired",
  "refunded",
]);

export const PaymentEventSchema = z.object({
  event_id: z.string().min(1),
  provider: PaymentProviderSchema,
  provider_quote_id: z.string().min(1),
  payment_quote_id: z.string().min(1).optional(),
  type: PaymentEventTypeSchema,
  amount_cents: z.number().int().nonnegative().optional(),
  currency: z.literal("USD").optional(),
  occurred_at: z.string().datetime({ offset: true }),
  raw: z.unknown().optional(),
});

export const FollowUpRequestSchema = z
  .object({
    call_id: z.string().min(1),
    patient_id: z.string().min(1),
    patient_display_name: z.string().min(1),
    requested_channel: FollowUpChannelSchema.optional(),
    preferred_contact_method: FollowUpChannelSchema.optional(),
    language: FollowUpLanguageSchema,
    followup_reason: FollowUpReasonSchema,
    recipient: FollowUpRecipientSchema,
    clinic: FollowUpClinicSchema,
    appointment: FollowUpAppointmentSchema,
    payment_quote: PaymentQuoteSchema.optional(),
    summary: z.string().min(1),
  })
  .superRefine((request, ctx) => {
    if (request.requested_channel === "sms" && !request.recipient.phone_e164) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recipient", "phone_e164"],
        message: "SMS follow-up requires recipient.phone_e164",
      });
    }

    if (request.requested_channel === "email" && !request.recipient.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recipient", "email"],
        message: "Email follow-up requires recipient.email",
      });
    }

    if (!request.recipient.phone_e164 && !request.recipient.email) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recipient"],
        message: "Follow-up requires at least one recipient contact method",
      });
    }

    if (
      request.payment_quote &&
      request.payment_quote.patient_id !== request.patient_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payment_quote", "patient_id"],
        message: "Payment quote patient_id must match follow-up patient_id",
      });
    }

    if (
      request.payment_quote &&
      request.payment_quote.appointment_id !==
        request.appointment.appointment_id
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["payment_quote", "appointment_id"],
        message:
          "Payment quote appointment_id must match follow-up appointment_id",
      });
    }
  });

export const FollowUpResultSchema = z.object({
  result_id: z.string().min(1),
  call_id: z.string().min(1),
  patient_id: z.string().min(1),
  appointment_id: z.string().min(1),
  requested_channel: FollowUpChannelSchema.optional(),
  resolved_channel: FollowUpChannelSchema,
  followup_reason: FollowUpReasonSchema,
  status: FollowUpStatusSchema,
  provider: FollowUpProviderSchema,
  idempotency_key: z.string().min(1),
  provider_message_id: z.string().min(1).optional(),
  created_at: z.string().datetime({ offset: true }),
  sent_at: z.string().datetime({ offset: true }).optional(),
  error_code: z.string().min(1).optional(),
  error_message: z.string().min(1).optional(),
});

// Stripe-side: copay-invoice-status events emitted into the dashboard's event
// stream (e.g. "copay_invoice_sent", "copay_invoice_paid").
export const CopayDashboardPayloadSchema = z
  .object({
    event_type: CopayDashboardEventTypeSchema,
    call_id: z.string().min(1),
    patient: z.object({
      patient_id: z.string().min(1),
      display_name: z.string().min(1),
      preferred_contact_method: FollowUpChannelSchema.optional(),
      recipient: FollowUpRecipientSchema.optional(),
    }),
    appointment: z.object({
      appointment_id: z.string().min(1),
      provider_name: z.string().min(1),
      location_name: z.string().min(1),
      start_at: z.string().datetime({ offset: true }),
      start_display: z.string().min(1),
    }),
    billing: z.object({
      invoice_id: z.string().min(1),
      invoice_type: z.literal("copay"),
      amount_due_cents: z.number().int().nonnegative(),
      amount_paid_cents: z.number().int().nonnegative(),
      currency: z.literal("USD"),
      status: BillingInvoiceStatusSchema,
      payment_url: z.string().url().optional(),
      provider: PaymentProviderSchema.optional(),
      provider_invoice_id: z.string().min(1).optional(),
      provider_customer_id: z.string().min(1).optional(),
      created_at: z.string().datetime({ offset: true }).optional(),
      paid_at: z.string().datetime({ offset: true }).optional(),
    }),
    delivery: z
      .object({
        result_id: z.string().min(1),
        channel: FollowUpChannelSchema,
        status: FollowUpStatusSchema,
        provider: FollowUpProviderSchema,
        provider_message_id: z.string().min(1).optional(),
        idempotency_key: z.string().min(1),
        sent_at: z.string().datetime({ offset: true }).optional(),
      })
      .optional(),
  })
  .superRefine((payload, ctx) => {
    if (payload.event_type === "copay_invoice_sent" && !payload.delivery) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["delivery"],
        message: "copay_invoice_sent payloads require delivery details",
      });
    }
  });

export type FollowUpChannel = z.infer<typeof FollowUpChannelSchema>;
export type FollowUpReason = z.infer<typeof FollowUpReasonSchema>;
export type FollowUpLanguage = z.infer<typeof FollowUpLanguageSchema>;
export type FollowUpStatus = z.infer<typeof FollowUpStatusSchema>;
export type FollowUpProvider = z.infer<typeof FollowUpProviderSchema>;
export type FollowUpRequest = z.infer<typeof FollowUpRequestSchema>;
export type FollowUpResult = z.infer<typeof FollowUpResultSchema>;
export type CopayDashboardPayload = z.infer<typeof CopayDashboardPayloadSchema>;
export type CopayDashboardEventType = z.infer<typeof CopayDashboardEventTypeSchema>;
export type PaymentProvider = z.infer<typeof PaymentProviderSchema>;
export type BillingInvoiceStatus = z.infer<typeof BillingInvoiceStatusSchema>;
export type PaymentChain = z.infer<typeof PaymentChainSchema>;
export type PaymentDepositAddress = z.infer<typeof PaymentDepositAddressSchema>;
export type PaymentQuoteStatus = z.infer<typeof PaymentQuoteStatusSchema>;
export type PaymentQuote = z.infer<typeof PaymentQuoteSchema>;
export type PaymentQuoteRequest = z.infer<typeof PaymentQuoteRequestSchema>;
export type PaymentQuoteCreateRequest = z.infer<typeof PaymentQuoteCreateRequestSchema>;
export type PaymentEventType = z.infer<typeof PaymentEventTypeSchema>;
export type PaymentEvent = z.infer<typeof PaymentEventSchema>;
