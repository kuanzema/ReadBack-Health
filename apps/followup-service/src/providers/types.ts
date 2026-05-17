import type { FollowUpChannel, FollowUpProvider } from "@readback/contracts";
import type { FollowUpMessage } from "../templates";

export type SmsDeliveryInput = {
  to_number: string;
  message: FollowUpMessage;
  idempotency_key: string;
};

export type EmailDeliveryInput = {
  to_email: string;
  message: FollowUpMessage;
  idempotency_key: string;
};

export type DeliveryProviderResult = {
  provider: FollowUpProvider;
  provider_message_id?: string;
};

export type DeliveryProvider = {
  name: FollowUpProvider;
  providerForChannel?(channel: FollowUpChannel): FollowUpProvider;
  sendSms(input: SmsDeliveryInput): Promise<DeliveryProviderResult>;
  sendEmail(input: EmailDeliveryInput): Promise<DeliveryProviderResult>;
};
