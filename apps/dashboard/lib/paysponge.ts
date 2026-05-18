import "server-only";

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import {
  MissingEnvError,
  PaySpongeClient,
  PaySpongeRequestError,
  createPaySpongeClient,
  type PaySpongePaymentLink,
} from "@readback/paysponge";
import type {
  PaymentEvent,
  PaymentQuote,
  PaymentQuoteCreateRequest,
  PaymentQuoteStatus,
} from "@readback/contracts";

export { MissingEnvError, PaySpongeRequestError };
export {
  isMissingEnvError,
  isPaySpongeRequestError,
  isPaySpongeSignatureError,
} from "@readback/paysponge";

let _client: PaySpongeClient | null = null;

export function getPaySponge(): PaySpongeClient {
  if (_client) return _client;
  const apiKey = process.env.PAYSPONGE_API_KEY;
  if (!apiKey) throw new MissingEnvError("PAYSPONGE_API_KEY");
  const baseUrl = process.env.PAYSPONGE_API_BASE_URL;
  _client = createPaySpongeClient({ apiKey, baseUrl });
  return _client;
}

export function getDefaultCallbackUrl(): string | undefined {
  const explicit = process.env.PAYSPONGE_WEBHOOK_URL;
  if (explicit) return explicit;
  const appBase = process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_BASE_URL;
  if (!appBase) return undefined;
  return `${appBase.replace(/\/$/, "")}/api/paysponge/webhook`;
}

export interface CreateCopayLinkInput extends PaymentQuoteCreateRequest {
  callback_url_override?: string;
}

export async function createCopayLink(input: CreateCopayLinkInput): Promise<PaymentQuote> {
  const client = getPaySponge();
  const description =
    input.description ?? `Copay for appointment ${input.appointment_id}`;
  const callbackUrl = input.callback_url_override ?? input.callback_url ?? getDefaultCallbackUrl();

  const link = await client.createPaymentLink({
    amountCents: input.copay_cents,
    currency: "USD",
    description,
    callbackUrl,
    expiresInMinutes: input.expires_in_minutes,
    metadata: {
      patient_id: input.patient_id,
      appointment_id: input.appointment_id,
      kind: "copay",
    },
  });

  return paymentLinkToQuote(link, input);
}

export function paymentLinkToQuote(
  link: PaySpongePaymentLink,
  input: PaymentQuoteCreateRequest,
): PaymentQuote {
  return {
    payment_quote_id: `pq_${link.id}`,
    patient_id: input.patient_id,
    appointment_id: input.appointment_id,
    copay_cents: link.amountCents || input.copay_cents,
    currency: "USD",
    status: providerStatusToQuoteStatus(link.status),
    payment_url: link.shareUrl || undefined,
    provider: "paysponge",
    provider_quote_id: link.id,
    provider_x402_url: link.x402Url,
    provider_mpp_url: link.mppUrl,
    expires_at: link.expiresAt,
    created_at: link.createdAt,
    paid_at: link.paidAt,
  };
}

function providerStatusToQuoteStatus(status: PaySpongePaymentLink["status"]): PaymentQuoteStatus {
  switch (status) {
    case "paid":
      return "paid";
    case "expired":
      return "expired";
    case "failed":
      return "failed";
    case "refunded":
      return "refunded";
    default:
      return "link_created";
  }
}

// State persists to a JSON file so the in-memory store survives dashboard
// restarts and HMR reloads. Override location with PAYSPONGE_STORE_PATH;
// default is apps/dashboard/.data/payments.json (gitignored).
const STORE_PATH = resolve(
  process.env.PAYSPONGE_STORE_PATH ?? resolve(process.cwd(), ".data", "payments.json"),
);

interface PersistedStore {
  quotes: PaymentQuote[];
  events: PaymentEvent[];
}

const quoteStore = new Map<string, PaymentQuote>();
const quoteByProviderId = new Map<string, string>();
const eventLog: PaymentEvent[] = [];
let _loaded = false;

function ensureLoaded(): void {
  if (_loaded) return;
  _loaded = true;
  try {
    if (!existsSync(STORE_PATH)) return;
    const raw = readFileSync(STORE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as PersistedStore;
    for (const q of parsed.quotes ?? []) {
      quoteStore.set(q.payment_quote_id, q);
      if (q.provider_quote_id) {
        quoteByProviderId.set(q.provider_quote_id, q.payment_quote_id);
      }
    }
    for (const e of parsed.events ?? []) eventLog.push(e);
    console.info(
      `[paysponge] loaded ${parsed.quotes?.length ?? 0} quotes, ${parsed.events?.length ?? 0} events from ${STORE_PATH}`,
    );
  } catch (err) {
    console.warn(`[paysponge] failed to load store from ${STORE_PATH}:`, err);
  }
}

function persist(): void {
  try {
    mkdirSync(dirname(STORE_PATH), { recursive: true });
    const data: PersistedStore = {
      quotes: Array.from(quoteStore.values()),
      events: eventLog,
    };
    const tmp = `${STORE_PATH}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.warn(`[paysponge] failed to persist store to ${STORE_PATH}:`, err);
  }
}

export function saveQuote(quote: PaymentQuote): PaymentQuote {
  ensureLoaded();
  quoteStore.set(quote.payment_quote_id, quote);
  if (quote.provider_quote_id) {
    quoteByProviderId.set(quote.provider_quote_id, quote.payment_quote_id);
  }
  persist();
  return quote;
}

export function getQuote(id: string): PaymentQuote | null {
  ensureLoaded();
  return quoteStore.get(id) ?? null;
}

export function findQuoteByProviderId(providerId: string): PaymentQuote | null {
  ensureLoaded();
  const id = quoteByProviderId.get(providerId);
  return id ? (quoteStore.get(id) ?? null) : null;
}

export function findQuoteByAppointmentId(appointmentId: string): PaymentQuote | null {
  ensureLoaded();
  for (const quote of quoteStore.values()) {
    if (quote.appointment_id === appointmentId) return quote;
  }
  return null;
}

export function applyEvent(event: PaymentEvent): PaymentQuote | null {
  ensureLoaded();
  eventLog.push(event);
  const quote = findQuoteByProviderId(event.provider_quote_id);
  if (!quote) {
    persist();
    return null;
  }

  const nextStatus = eventTypeToStatus(event.type, quote.status);
  const updated: PaymentQuote = {
    ...quote,
    status: nextStatus,
    paid_at: event.type === "paid" ? event.occurred_at : quote.paid_at,
  };
  quoteStore.set(quote.payment_quote_id, updated);
  persist();
  return updated;
}

function eventTypeToStatus(
  type: PaymentEvent["type"],
  current: PaymentQuoteStatus,
): PaymentQuoteStatus {
  switch (type) {
    case "paid":
      return "paid";
    case "failed":
      return "failed";
    case "expired":
      return current === "paid" ? current : "expired";
    case "refunded":
      return "refunded";
    case "created":
      return current === "estimated" || current === "unavailable" ? "link_created" : current;
    default:
      return current;
  }
}

export function listEvents(): readonly PaymentEvent[] {
  ensureLoaded();
  return eventLog;
}
