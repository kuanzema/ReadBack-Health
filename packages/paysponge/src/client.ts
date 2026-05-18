import { PaySpongeRequestError } from "./errors";
import type {
  CreatePaymentLinkInput,
  ListEventsInput,
  ListEventsResult,
  PaySpongeEvent,
  PaySpongePaymentLink,
} from "./types";

export interface PaySpongeClientOptions {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

// Confirmed in the merchant dashboard: api.paysponge.com is the REST host;
// gateway.paysponge.com is the dashboard SPA. Consumer pay endpoints live at
// /x402/pay/<id> and /mpp/pay/<id>. Merchant create/list endpoints are likely
// under /v1/... — override via PAYSPONGE_API_BASE_URL if the docs say otherwise.
const DEFAULT_BASE_URL = "https://api.paysponge.com";

const ENDPOINTS = {
  createPaymentLink: "/v1/payment-links",
  getPaymentLink: (id: string) => `/v1/payment-links/${encodeURIComponent(id)}`,
  listEvents: "/v1/events",
} as const;

export class PaySpongeClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: PaySpongeClientOptions) {
    if (!opts.apiKey) throw new Error("PaySpongeClient requires apiKey");
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? DEFAULT_BASE_URL).replace(/\/$/, "");
    this.fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  }

  async createPaymentLink(input: CreatePaymentLinkInput): Promise<PaySpongePaymentLink> {
    const body = {
      amount: input.amountCents / 100,
      currency: input.currency ?? "USD",
      description: input.description,
      callback_url: input.callbackUrl,
      expires_in_minutes: input.expiresInMinutes,
      metadata: input.metadata,
      max_uses: 1,
    };
    const json = await this.request<unknown>("POST", ENDPOINTS.createPaymentLink, body);
    return normalizePaymentLink(json);
  }

  async getPaymentLink(id: string): Promise<PaySpongePaymentLink> {
    const json = await this.request<unknown>("GET", ENDPOINTS.getPaymentLink(id));
    return normalizePaymentLink(json);
  }

  async listEvents(input: ListEventsInput = {}): Promise<ListEventsResult> {
    const params = new URLSearchParams();
    if (input.after !== undefined) params.set("after", String(input.after));
    if (input.limit !== undefined) params.set("limit", String(input.limit));
    const path = params.toString() ? `${ENDPOINTS.listEvents}?${params}` : ENDPOINTS.listEvents;
    const json = await this.request<unknown>("GET", path);
    return normalizeEventList(json);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (cause) {
      throw new PaySpongeRequestError(`PaySponge ${method} ${path} network error`, 0, undefined, cause);
    }

    const text = await response.text();
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!response.ok) {
      throw new PaySpongeRequestError(
        `PaySponge ${method} ${path} failed: ${response.status}`,
        response.status,
        parsed,
      );
    }

    return parsed as T;
  }
}

export function createPaySpongeClient(opts: PaySpongeClientOptions): PaySpongeClient {
  return new PaySpongeClient(opts);
}

function normalizePaymentLink(raw: unknown): PaySpongePaymentLink {
  const obj = (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
  const data = (obj.data && typeof obj.data === "object" ? (obj.data as Record<string, unknown>) : obj);
  const id = str(data.id) ?? str(data.payment_link_id) ?? str(data.paymentLinkId);
  if (!id) throw new PaySpongeRequestError("PaySponge response missing id", 502, raw);
  const status = (str(data.status) ?? "open") as PaySpongePaymentLink["status"];
  const amountCents = toAmountCents(data);
  return {
    id,
    amountCents,
    currency: (str(data.currency) ?? "USD") as "USD",
    status,
    shareUrl: str(data.share_url) ?? str(data.shareUrl) ?? str(data.url) ?? "",
    x402Url: str(data.x402_url) ?? str(data.x402Url),
    mppUrl: str(data.mpp_url) ?? str(data.mppUrl),
    expiresAt: str(data.expires_at) ?? str(data.expiresAt),
    createdAt: str(data.created_at) ?? str(data.createdAt),
    paidAt: str(data.paid_at) ?? str(data.paidAt),
    metadata: data.metadata && typeof data.metadata === "object" ? (data.metadata as Record<string, string>) : undefined,
  };
}

function normalizeEventList(raw: unknown): ListEventsResult {
  const obj = (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
  const list = Array.isArray(obj.events)
    ? (obj.events as unknown[])
    : Array.isArray(obj.data)
      ? (obj.data as unknown[])
      : Array.isArray(raw)
        ? (raw as unknown[])
        : [];
  const events = list.map((item) => normalizeEvent(item));
  const nextCursor = str(obj.next_cursor) ?? str(obj.nextCursor) ?? null;
  return { events, nextCursor };
}

function normalizeEvent(raw: unknown): PaySpongeEvent {
  const data = (raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {});
  return {
    id: str(data.id) ?? str(data.event_id) ?? "",
    type: (str(data.type) ?? "payment_link.created") as PaySpongeEvent["type"],
    paymentLinkId: str(data.payment_link_id) ?? str(data.paymentLinkId) ?? "",
    amountCents: toAmountCents(data),
    currency: (str(data.currency) ?? undefined) as "USD" | undefined,
    occurredAt: str(data.occurred_at) ?? str(data.occurredAt) ?? str(data.created_at) ?? new Date().toISOString(),
    raw,
  };
}

function str(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

function toAmountCents(data: Record<string, unknown>): number {
  if (typeof data.amount_cents === "number") return data.amount_cents;
  if (typeof data.amountCents === "number") return data.amountCents;
  if (typeof data.amount === "number") return Math.round(data.amount * 100);
  if (typeof data.amount === "string") {
    const n = Number(data.amount);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return 0;
}
