import type {
  DeliveryProvider,
  DeliveryProviderResult,
  EmailDeliveryInput,
  SmsDeliveryInput,
} from "./types";

export type MockDeliveryRecord =
  | ({ channel: "sms" } & SmsDeliveryInput)
  | ({ channel: "email" } & EmailDeliveryInput);

export class MockDeliveryProvider implements DeliveryProvider {
  readonly name = "mock";
  readonly sent: MockDeliveryRecord[] = [];

  async sendSms(input: SmsDeliveryInput): Promise<DeliveryProviderResult> {
    this.sent.push({ channel: "sms", ...input });
    return {
      provider: "mock",
      provider_message_id: `mock_sms_${this.sent.length}`,
    };
  }

  async sendEmail(input: EmailDeliveryInput): Promise<DeliveryProviderResult> {
    this.sent.push({ channel: "email", ...input });
    return {
      provider: "mock",
      provider_message_id: `mock_email_${this.sent.length}`,
    };
  }
}
