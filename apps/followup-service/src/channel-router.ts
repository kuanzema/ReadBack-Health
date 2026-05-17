import type { FollowUpChannel, FollowUpRequest } from "@readback/contracts";

export type ChannelRouteReason =
  | "requested_channel"
  | "preferred_channel"
  | "sms_missing_phone_fallback"
  | "email_missing_address_fallback"
  | "default_sms"
  | "default_email";

export type ChannelRoute = {
  channel: FollowUpChannel;
  reason: ChannelRouteReason;
};

type ContactMethods = FollowUpRequest["recipient"];

export class ChannelRoutingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChannelRoutingError";
  }
}

export function resolveFollowUpChannel(request: FollowUpRequest): ChannelRoute {
  const { requested_channel, preferred_contact_method, recipient } = request;

  if (requested_channel) {
    assertChannelAvailable(requested_channel, recipient);
    return { channel: requested_channel, reason: "requested_channel" };
  }

  if (preferred_contact_method) {
    if (canSend(preferred_contact_method, recipient)) {
      return { channel: preferred_contact_method, reason: "preferred_channel" };
    }

    const fallback = otherChannel(preferred_contact_method);
    if (canSend(fallback, recipient)) {
      return {
        channel: fallback,
        reason:
          preferred_contact_method === "sms"
            ? "sms_missing_phone_fallback"
            : "email_missing_address_fallback",
      };
    }
  }

  if (recipient.phone_e164) {
    return { channel: "sms", reason: "default_sms" };
  }

  if (recipient.email) {
    return { channel: "email", reason: "default_email" };
  }

  throw new ChannelRoutingError(
    "Cannot resolve follow-up channel without phone_e164 or email",
  );
}

function assertChannelAvailable(
  channel: FollowUpChannel,
  recipient: ContactMethods,
): void {
  if (!canSend(channel, recipient)) {
    throw new ChannelRoutingError(
      channel === "sms"
        ? "Requested SMS follow-up requires recipient.phone_e164"
        : "Requested email follow-up requires recipient.email",
    );
  }
}

function canSend(channel: FollowUpChannel, recipient: ContactMethods): boolean {
  return channel === "sms" ? Boolean(recipient.phone_e164) : Boolean(recipient.email);
}

function otherChannel(channel: FollowUpChannel): FollowUpChannel {
  return channel === "sms" ? "email" : "sms";
}
