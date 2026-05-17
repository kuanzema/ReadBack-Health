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
export const PaymentProviderSchema = z.enum(["mock", "stripe"]);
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
export const PaymentQuoteStatusSchema = z.enum([
  "estimated",
  "unavailable",
  "link_created",
  "paid",
  "void",
  "uncollectible",
]);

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
    provider_payment_id: z.string().min(1).optional(),
    provider_customer_id: z.string().min(1).optional(),
    payment_status: BillingInvoiceStatusSchema.optional(),
    amount_paid_cents: z.number().int().nonnegative().optional(),
    created_at: z.string().datetime({ offset: true }).optional(),
    paid_at: z.string().datetime({ offset: true }).optional(),
    error_code: z.string().min(1).optional(),
    error_message: z.string().min(1).optional(),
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
export type PaymentProvider = z.infer<typeof PaymentProviderSchema>;
export type BillingInvoiceStatus = z.infer<typeof BillingInvoiceStatusSchema>;
export type CopayDashboardEventType = z.infer<
  typeof CopayDashboardEventTypeSchema
>;
export type PaymentQuoteStatus = z.infer<typeof PaymentQuoteStatusSchema>;
export type PaymentQuoteRequest = z.infer<typeof PaymentQuoteRequestSchema>;
export type PaymentQuote = z.infer<typeof PaymentQuoteSchema>;
