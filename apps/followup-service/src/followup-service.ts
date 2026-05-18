import {
  FollowUpRequestSchema,
  type FollowUpRequest,
  type FollowUpResult,
} from "@readback/contracts";
import { resolveFollowUpChannel } from "./channel-router";
import { createFollowUpIdempotencyKeyFromRequest } from "./idempotency";
import type { DeliveryProvider } from "./providers/types";
import type { FollowUpStore } from "./store/types";
import { renderFollowUpMessage } from "./templates";

export type PaymentLinkFetcher = (input: {
  patientId: string;
  appointmentId: string;
  copayCents: number;
}) => Promise<{ paymentUrl?: string } | null>;

export type SendFollowUpDependencies = {
  provider: DeliveryProvider;
  store: FollowUpStore;
  now?: () => Date;
  createResultId?: () => string;
  paymentLinkFetcher?: PaymentLinkFetcher;
};

export class FollowUpValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FollowUpValidationError";
  }
}

export async function sendFollowUp(
  input: unknown,
  dependencies: SendFollowUpDependencies,
): Promise<FollowUpResult> {
  const parsed = FollowUpRequestSchema.safeParse(input);
  if (!parsed.success) {
    throw new FollowUpValidationError(parsed.error.message);
  }

  const request = parsed.data;
  const route = resolveFollowUpChannel(request);
  const providerName =
    dependencies.provider.providerForChannel?.(route.channel) ??
    dependencies.provider.name;
  const idempotencyKey = createFollowUpIdempotencyKeyFromRequest(
    request,
    route.channel,
  );
  const claim = await dependencies.store.claimIdempotencyKey(idempotencyKey);
  const createdAt = toIso(dependencies.now?.() ?? new Date());
  const createResultId = dependencies.createResultId ?? defaultResultId;

  if (!claim.claimed && claim.existingResult?.status !== "failed") {
    const duplicateResult: FollowUpResult = {
      result_id: createResultId(),
      call_id: request.call_id,
      patient_id: request.patient_id,
      appointment_id: request.appointment.appointment_id,
      requested_channel: request.requested_channel,
      resolved_channel: route.channel,
      followup_reason: request.followup_reason,
      status: "skipped_duplicate",
      provider: claim.existingResult?.provider ?? providerName,
      idempotency_key: idempotencyKey,
      created_at: createdAt,
    };
    await dependencies.store.saveFollowUpResult(duplicateResult);
    return duplicateResult;
  }

  const paymentUrl = await maybeFetchPaymentUrl(request, dependencies.paymentLinkFetcher);
  const message = renderFollowUpMessage(request, route.channel, {
    paymentUrl,
    copayCents: request.appointment.copay_cents,
  });

  try {
    const delivery =
      route.channel === "sms"
        ? await dependencies.provider.sendSms({
            to_number: request.recipient.phone_e164!,
            message,
            idempotency_key: idempotencyKey,
          })
        : await dependencies.provider.sendEmail({
            to_email: request.recipient.email!,
            message,
            idempotency_key: idempotencyKey,
          });

    const result: FollowUpResult = {
      result_id: createResultId(),
      call_id: request.call_id,
      patient_id: request.patient_id,
      appointment_id: request.appointment.appointment_id,
      requested_channel: request.requested_channel,
      resolved_channel: route.channel,
      followup_reason: request.followup_reason,
      status: "sent",
      provider: delivery.provider,
      idempotency_key: idempotencyKey,
      provider_message_id: delivery.provider_message_id,
      created_at: createdAt,
      sent_at: createdAt,
    };
    await dependencies.store.saveFollowUpResult(result);
    return result;
  } catch (error) {
    const result: FollowUpResult = {
      result_id: createResultId(),
      call_id: request.call_id,
      patient_id: request.patient_id,
      appointment_id: request.appointment.appointment_id,
      requested_channel: request.requested_channel,
      resolved_channel: route.channel,
      followup_reason: request.followup_reason,
      status: "failed",
      provider: providerName,
      idempotency_key: idempotencyKey,
      created_at: createdAt,
      error_code: "provider_error",
      error_message: error instanceof Error ? error.message : "Provider error",
    };
    await dependencies.store.saveFollowUpResult(result);
    return result;
  }
}

function toIso(date: Date): string {
  return date.toISOString();
}

function defaultResultId(): string {
  return `fur_${Date.now()}`;
}

async function maybeFetchPaymentUrl(
  request: FollowUpRequest,
  fetcher: PaymentLinkFetcher | undefined,
): Promise<string | undefined> {
  if (!fetcher) return undefined;
  const copay = request.appointment.copay_cents;
  if (!copay || copay <= 0) return undefined;
  try {
    const result = await fetcher({
      patientId: request.patient_id,
      appointmentId: request.appointment.appointment_id,
      copayCents: copay,
    });
    return result?.paymentUrl;
  } catch (err) {
    // Payment-link fetch failures must never block the follow-up itself.
    console.warn("[followup-service] payment link fetch failed:", err);
    return undefined;
  }
}
