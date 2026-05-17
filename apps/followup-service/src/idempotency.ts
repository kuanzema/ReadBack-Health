import type {
  FollowUpChannel,
  FollowUpReason,
  FollowUpRequest,
} from "@readback/contracts";

export type FollowUpIdempotencyInput = {
  call_id: string;
  channel: FollowUpChannel;
  appointment_id: string;
  followup_reason: FollowUpReason;
};

export function createFollowUpIdempotencyKey(
  input: FollowUpIdempotencyInput,
): string {
  return [
    input.call_id,
    input.channel,
    input.appointment_id,
    input.followup_reason,
  ].join(":");
}

export function createFollowUpIdempotencyKeyFromRequest(
  request: FollowUpRequest,
  channel: FollowUpChannel,
): string {
  return createFollowUpIdempotencyKey({
    call_id: request.call_id,
    channel,
    appointment_id: request.appointment.appointment_id,
    followup_reason: request.followup_reason,
  });
}
