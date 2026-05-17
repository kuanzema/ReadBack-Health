import { describe, expect, it, vi } from "vitest";

import appointmentEmailRequest from "../../../../packages/contracts/examples/followup-request.appointment-confirmed.email.en.json";
import { FollowUpRequestSchema } from "@readback/contracts";
import { resolveFollowUpChannel } from "../channel-router";
import { createFollowUpIdempotencyKeyFromRequest } from "../idempotency";
import { renderFollowUpMessage } from "../templates";
import { AgentMailProvider } from "./agentmail";

describe("AgentMailProvider", () => {
  it("sends email using AgentMail's inbox message shape", async () => {
    const fetchCalls: Array<[string, RequestInit]> = [];
    const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      fetchCalls.push([String(url), init ?? {}]);
      return new Response(JSON.stringify({ id: "msg_agentmail_123" }), {
        status: 200,
      });
    });
    const request = FollowUpRequestSchema.parse(appointmentEmailRequest);
    const route = resolveFollowUpChannel(request);
    const message = renderFollowUpMessage(request, route.channel);
    const provider = new AgentMailProvider({
      apiKey: "test_key",
      inboxId: "markma@agentmail.to",
      apiBaseUrl: "https://api.agentmail.test/v0",
      fetch: fetchMock as typeof fetch,
    });

    const result = await provider.sendEmail({
      to_email: request.recipient.email!,
      message,
      idempotency_key: createFollowUpIdempotencyKeyFromRequest(
        request,
        route.channel,
      ),
    });

    expect(result).toEqual({
      provider: "agentmail",
      provider_message_id: "msg_agentmail_123",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.agentmail.test/v0/inboxes/markma%40agentmail.to/messages/send",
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
      to: "makuanze@gmail.com",
      subject: "Appointment Confirmation - Dr. Lisa Chen",
    });
    expect(body.text).toContain("May 18 at 10:40 AM");
    expect(body.html).toContain("<p>");
  });
});
