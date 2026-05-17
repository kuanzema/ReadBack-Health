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

export const PaymentQuoteSchema = z.object({
  payment_quote_id: z.string().min(1),
  patient_id: z.string().min(1),
  appointment_id: z.string().min(1),
  copay_cents: z.number().int().nonnegative(),
  currency: z.literal("USD"),
  status: z.enum(["estimated", "unavailable", "link_created"]),
  payment_url: z.string().url().optional(),
});

export type FollowUpChannel = z.infer<typeof FollowUpChannelSchema>;
export type FollowUpReason = z.infer<typeof FollowUpReasonSchema>;
export type FollowUpLanguage = z.infer<typeof FollowUpLanguageSchema>;
export type FollowUpStatus = z.infer<typeof FollowUpStatusSchema>;
export type FollowUpProvider = z.infer<typeof FollowUpProviderSchema>;
export type FollowUpRequest = z.infer<typeof FollowUpRequestSchema>;
export type FollowUpResult = z.infer<typeof FollowUpResultSchema>;
export type PaymentQuote = z.infer<typeof PaymentQuoteSchema>;
