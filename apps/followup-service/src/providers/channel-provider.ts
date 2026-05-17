import type { FollowUpChannel, FollowUpProvider } from "@readback/contracts";
import type {
  DeliveryProvider,
  DeliveryProviderResult,
  EmailDeliveryInput,
  SmsDeliveryInput,
} from "./types";

export type ChannelDeliveryProviderConfig = {
  smsProvider: Pick<DeliveryProvider, "name" | "sendSms">;
  emailProvider: Pick<DeliveryProvider, "name" | "sendEmail">;
};

export class ChannelDeliveryProvider implements DeliveryProvider {
  readonly name: FollowUpProvider;

  constructor(private readonly config: ChannelDeliveryProviderConfig) {
    this.name = config.smsProvider.name;
  }

  providerForChannel(channel: FollowUpChannel): FollowUpProvider {
    return channel === "sms"
      ? this.config.smsProvider.name
      : this.config.emailProvider.name;
  }

  sendSms(input: SmsDeliveryInput): Promise<DeliveryProviderResult> {
    return this.config.smsProvider.sendSms(input);
  }

  sendEmail(input: EmailDeliveryInput): Promise<DeliveryProviderResult> {
    return this.config.emailProvider.sendEmail(input);
  }
}
