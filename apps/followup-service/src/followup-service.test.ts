import { describe, expect, it } from "vitest";

import appointmentEmailRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import appointmentSmsRequest from "../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import {
  FollowUpValidationError,
  sendFollowUp,
} from "./followup-service";
import { MockDeliveryProvider } from "./providers/mock";
import type {
  DeliveryProvider,
  EmailDeliveryInput,
  SmsDeliveryInput,
} from "./providers/types";
import { MemoryFollowUpStore } from "./store/memory";

const fixedNow = () => new Date("2026-05-17T16:04:10Z");

function createResultIdFactory() {
  let count = 0;
  return () => {
    count += 1;
    return `fur_test_${count}`;
  };
}

describe("sendFollowUp", () => {
  it("sends SMS using contracts, router, idempotency, templates, provider, and store", async () => {
    const provider = new MockDeliveryProvider();
    const store = new MemoryFollowUpStore();

    const result = await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId: createResultIdFactory(),
    });

    expect(result).toMatchObject({
      result_id: "fur_test_1",
      status: "sent",
      provider: "mock",
      resolved_channel: "sms",
      idempotency_key:
        "call_2026_05_17_001:sms:appt_123:appointment_confirmed",
      provider_message_id: "mock_sms_1",
    });
    expect(provider.sent).toHaveLength(1);
    await expect(
      store.getFollowUpResultByKey(result.idempotency_key),
    ).resolves.toEqual(result);
  });

  it("sends email using the same core flow", async () => {
    const provider = new MockDeliveryProvider();
    const store = new MemoryFollowUpStore();

    const result = await sendFollowUp(appointmentEmailRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId: createResultIdFactory(),
    });

    expect(result).toMatchObject({
      result_id: "fur_test_1",
      status: "sent",
      provider: "mock",
      resolved_channel: "email",
      idempotency_key:
        "call_2026_05_17_002:email:appt_124:appointment_confirmed",
      provider_message_id: "mock_email_1",
    });
    expect(provider.sent).toHaveLength(1);
  });

  it("skips duplicate sends before calling the provider a second time", async () => {
    const provider = new MockDeliveryProvider();
    const store = new MemoryFollowUpStore();
    const createResultId = createResultIdFactory();

    await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId,
    });
    const duplicate = await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId,
    });

    expect(provider.sent).toHaveLength(1);
    expect(duplicate.status).toBe("skipped_duplicate");
    expect(duplicate.result_id).toBe("fur_test_2");
  });

  it("returns a failed result when the provider throws", async () => {
    const provider: DeliveryProvider = {
      name: "mock",
      async sendSms(_input: SmsDeliveryInput) {
        throw new Error("SMS provider unavailable");
      },
      async sendEmail(_input: EmailDeliveryInput) {
        throw new Error("Email provider unavailable");
      },
    };
    const store = new MemoryFollowUpStore();

    const result = await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId: createResultIdFactory(),
    });

    expect(result).toMatchObject({
      status: "failed",
      error_code: "provider_error",
      error_message: "SMS provider unavailable",
    });
  });

  it("allows retry after a failed provider attempt", async () => {
    let attempts = 0;
    const provider: DeliveryProvider = {
      name: "mock",
      async sendSms(_input: SmsDeliveryInput) {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("SMS provider unavailable");
        }
        return { provider: "mock", provider_message_id: "mock_sms_retry" };
      },
      async sendEmail(_input: EmailDeliveryInput) {
        throw new Error("Email provider unavailable");
      },
    };
    const store = new MemoryFollowUpStore();
    const createResultId = createResultIdFactory();

    const failed = await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId,
    });
    const retried = await sendFollowUp(appointmentSmsRequest, {
      provider,
      store,
      now: fixedNow,
      createResultId,
    });

    expect(failed.status).toBe("failed");
    expect(retried).toMatchObject({
      result_id: "fur_test_2",
      status: "sent",
      provider_message_id: "mock_sms_retry",
    });
    expect(attempts).toBe(2);
  });

  it("rejects invalid payloads before provider or store work", async () => {
    await expect(
      sendFollowUp(
        {
          ...appointmentSmsRequest,
          recipient: {},
        },
        {
          provider: new MockDeliveryProvider(),
          store: new MemoryFollowUpStore(),
        },
      ),
    ).rejects.toThrow(FollowUpValidationError);
  });
});
