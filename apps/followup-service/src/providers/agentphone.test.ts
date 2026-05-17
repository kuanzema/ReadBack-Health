import { describe, expect, it, vi } from "vitest";

import appointmentSmsRequest from "../../../../packages/contracts/examples/followup-request.appointment-confirmed.sms.zh-CN.json";
import { FollowUpRequestSchema } from "@readback/contracts";
import { resolveFollowUpChannel } from "../channel-router";
import { createFollowUpIdempotencyKeyFromRequest } from "../idempotency";
import { renderFollowUpMessage } from "../templates";
import { AgentPhoneProvider } from "./agentphone";

describe("AgentPhoneProvider", () => {
  it("sends SMS using AgentPhone's message shape", async () => {
    const fetchCalls: Array<[string, RequestInit]> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      fetchCalls.push([String(url), init ?? {}]);
      return new Response(JSON.stringify({ id: "msg_agentphone_123" }), {
        status: 200,
      });
    });
    const request = FollowUpRequestSchema.parse(appointmentSmsRequest);
    const route = resolveFollowUpChannel(request);
    const message = renderFollowUpMessage(request, route.channel);
    const provider = new AgentPhoneProvider({
      apiKey: "test_key",
      agentId: "agt_123",
      numberId: "num_123",
      apiBaseUrl: "https://api.agentphone.test/v1",
      fetch: fetchMock as typeof fetch,
    });

    const result = await provider.sendSms({
      to_number: request.recipient.phone_e164!,
      message,
      idempotency_key: createFollowUpIdempotencyKeyFromRequest(
        request,
        route.channel,
      ),
    });

    expect(result).toEqual({
      provider: "agentphone",
      provider_message_id: "msg_agentphone_123",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.agentphone.test/v1/messages",
      expect.objectContaining({
        method: "POST",
        headers: {
          Authorization: "Bearer test_key",
          "Content-Type": "application/json",
        },
        body: expect.any(String),
      }),
    );
    const [, init] = fetchCalls[0]!;
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({
      agent_id: "agt_123",
      number_id: "num_123",
      to_number: "+13127098123",
    });
    expect(body.body).toContain("5月17日上午9:20");
  });

  it("surfaces AgentPhone error details", async () => {
    const provider = new AgentPhoneProvider({
      apiKey: "test_key",
      agentId: "agt_123",
      numberId: "num_123",
      apiBaseUrl: "https://api.agentphone.test/v1",
      fetch: (async () =>
        new Response(
          JSON.stringify({
            error: {
              message: "Outbound SMS requires 10DLC registration",
            },
          }),
          { status: 403 },
        )) as typeof fetch,
    });

    await expect(
      provider.sendSms({
        to_number: "+13127098123",
        message: { text: "Confirmed" },
        idempotency_key: "call_1:sms:appt_1:appointment_confirmed",
      }),
    ).rejects.toThrow(
      "AgentPhone 403: Outbound SMS requires 10DLC registration",
    );
  });
});
