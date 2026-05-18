import { describe, expect, it, vi, type Mock } from "vitest";

import { PaySpongeClient } from "./client";
import { PaySpongeRequestError } from "./errors";

type FetchMock = Mock<(input: string | URL | Request, init?: RequestInit) => Promise<Response>>;

function mockFetch(body: unknown, init: ResponseInit = { status: 200 }): FetchMock {
  const fn = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => new Response(JSON.stringify(body), init));
  return fn as unknown as FetchMock;
}

describe("PaySpongeClient.createPaymentLink", () => {
  it("posts amount in dollars and normalizes response", async () => {
    const fetchImpl = mockFetch({
      id: "pl_demo",
      amount: 25,
      currency: "USD",
      status: "open",
      share_url: "https://gateway.paysponge.com/p/pl_demo",
      x402_url: "https://x402.paysponge.com/p/pl_demo",
      mpp_url: "https://mpp.paysponge.com/p/pl_demo",
      created_at: "2026-05-17T00:00:00.000Z",
    });
    const client = new PaySpongeClient({ apiKey: "sponge_test_x", fetchImpl: fetchImpl as unknown as typeof fetch });
    const link = await client.createPaymentLink({ amountCents: 2500, description: "copay" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const init = fetchImpl.mock.calls[0]?.[1];
    if (!init) throw new Error("expected fetch call to have init");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sponge_test_x");
    expect(JSON.parse(init.body as string)).toMatchObject({ amount: 25, description: "copay", max_uses: 1 });
    expect(link).toMatchObject({
      id: "pl_demo",
      amountCents: 2500,
      status: "open",
      shareUrl: "https://gateway.paysponge.com/p/pl_demo",
      x402Url: "https://x402.paysponge.com/p/pl_demo",
      mppUrl: "https://mpp.paysponge.com/p/pl_demo",
    });
  });

  it("throws PaySpongeRequestError on non-2xx", async () => {
    const fetchImpl = mockFetch({ error: "bad" }, { status: 400 });
    const client = new PaySpongeClient({ apiKey: "k", fetchImpl: fetchImpl as unknown as typeof fetch });
    await expect(client.createPaymentLink({ amountCents: 100 })).rejects.toBeInstanceOf(PaySpongeRequestError);
  });
});

describe("PaySpongeClient.getPaymentLink", () => {
  it("GETs the link by id", async () => {
    const fetchImpl = mockFetch({ id: "pl_1", status: "paid", amount_cents: 5000 });
    const client = new PaySpongeClient({ apiKey: "k", fetchImpl: fetchImpl as unknown as typeof fetch });
    const link = await client.getPaymentLink("pl_1");
    expect(link.id).toBe("pl_1");
    expect(link.status).toBe("paid");
    expect(link.amountCents).toBe(5000);
    const url = fetchImpl.mock.calls[0]?.[0];
    expect(String(url)).toContain("/v1/payment-links/pl_1");
  });
});

describe("PaySpongeClient.listEvents", () => {
  it("normalizes event arrays", async () => {
    const fetchImpl = mockFetch({
      events: [
        {
          id: "evt_1",
          type: "payment_link.paid",
          payment_link_id: "pl_1",
          amount_cents: 2500,
          currency: "USD",
          occurred_at: "2026-05-17T00:00:00.000Z",
        },
      ],
      next_cursor: null,
    });
    const client = new PaySpongeClient({ apiKey: "k", fetchImpl: fetchImpl as unknown as typeof fetch });
    const result = await client.listEvents({ limit: 10 });
    expect(result.events).toHaveLength(1);
    expect(result.events[0]).toMatchObject({
      id: "evt_1",
      type: "payment_link.paid",
      paymentLinkId: "pl_1",
      amountCents: 2500,
    });
  });
});
