import { createServer, type IncomingMessage, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createPaymentProvider,
  createFollowUpDeliveryProvider,
  readFollowUpServiceConfig,
  readStripePaymentConfig,
  type FollowUpServiceEnv,
} from "./config";
import { handleAgentPhoneWebhookRequest } from "./agentphone-webhook";
import { handleFollowUpHttpRequest } from "./http-handler";
import type { PaymentLinkFetcher } from "./followup-service";
import { createPaymentLinkFetcherFromEnv } from "./payment-link";
import {
  handleCopayFollowUpHttpRequest,
  handlePaymentQuoteHttpRequest,
} from "./payment-http-handler";
import { handleStripeWebhookRequest } from "./stripe-webhook";
import { MockDeliveryProvider } from "./providers/mock";
import { MockPaymentProvider } from "./payments/mock";
import type { DeliveryProvider } from "./providers/types";
import type { PaymentProvider } from "./payments/types";
import { MemoryFollowUpStore } from "./store/memory";
import { createSupabaseFollowUpStoreFromEnv } from "./store/supabase";
import type { FollowUpStore } from "./store/types";

export type FollowUpServerOptions = {
  env?: FollowUpServiceEnv;
  provider?: DeliveryProvider;
  paymentProvider?: PaymentProvider;
  store?: FollowUpStore;
  now?: () => Date;
  createResultId?: () => string;
  createPaymentQuoteId?: () => string;
  processedAgentPhoneWebhookIds?: Set<string>;
  processedStripeWebhookIds?: Set<string>;
  paymentLinkFetcher?: PaymentLinkFetcher;
};

export type FollowUpServerRequestDependencies = {
  env: FollowUpServiceEnv;
  provider: DeliveryProvider;
  paymentProvider: PaymentProvider;
  store: FollowUpStore;
  corsAllowedOrigins?: string[];
  now?: () => Date;
  createResultId?: () => string;
  createPaymentQuoteId?: () => string;
  processedAgentPhoneWebhookIds?: Set<string>;
  processedStripeWebhookIds?: Set<string>;
  paymentLinkFetcher?: PaymentLinkFetcher;
};

export function createFollowUpServer(
  options: FollowUpServerOptions = {},
): Server {
  const env = options.env ?? process.env;
  const store = options.store ?? createStoreFromEnv(env);
  const provider = options.provider ?? createProviderFromEnv(env);
  const paymentLinkFetcher =
    options.paymentLinkFetcher ?? createPaymentLinkFetcherFromEnv(env);
  const paymentProvider =
    options.paymentProvider ?? createPaymentProviderFromEnv(env);
  const corsAllowedOrigins = parseCorsAllowedOrigins(
    env.CORS_ALLOWED_ORIGINS,
  );
  const processedAgentPhoneWebhookIds =
    options.processedAgentPhoneWebhookIds ?? new Set<string>();
  const processedStripeWebhookIds =
    options.processedStripeWebhookIds ?? new Set<string>();
  const handlerDependencies: FollowUpServerRequestDependencies = {
    env,
    provider,
    paymentProvider,
    store,
    corsAllowedOrigins,
    now: options.now,
    createResultId: options.createResultId,
    createPaymentQuoteId: options.createPaymentQuoteId,
    processedAgentPhoneWebhookIds,
    processedStripeWebhookIds,
    paymentLinkFetcher,
  };

  return createServer(async (nodeRequest, nodeResponse) => {
    try {
      const request = await toWebRequest(nodeRequest);
      const response = await handleFollowUpServerRequest(
        request,
        handlerDependencies,
      );

      await writeNodeResponse(nodeResponse, response);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected server error";
      await writeNodeResponse(
        nodeResponse,
        withCorsHeaders(
          jsonResponse({ error: "server_error", message }, 500),
          new Request("http://localhost"),
          corsAllowedOrigins,
        ),
      );
    }
  });
}

export async function handleFollowUpServerRequest(
  request: Request,
  dependencies: FollowUpServerRequestDependencies,
): Promise<Response> {
  const url = new URL(request.url);
  const corsAllowedOrigins =
    dependencies.corsAllowedOrigins ??
    parseCorsAllowedOrigins(dependencies.env.CORS_ALLOWED_ORIGINS);

  let response: Response;
  if (request.method === "OPTIONS") {
    response = new Response(null, { status: 204 });
  } else if (request.method === "GET" && url.pathname === "/health") {
    response = jsonResponse({ ok: true, service: "followup-service" }, 200);
  } else if (url.pathname === "/followups") {
    response = await handleFollowUpHttpRequest(request, {
      provider: dependencies.provider,
      store: dependencies.store,
      now: dependencies.now,
      createResultId: dependencies.createResultId,
      paymentLinkFetcher: dependencies.paymentLinkFetcher,
    });
  } else if (url.pathname === "/payments/copay") {
    response = await handlePaymentQuoteHttpRequest(request, {
      paymentProvider: dependencies.paymentProvider,
      store: dependencies.store,
      now: dependencies.now,
      createPaymentQuoteId: dependencies.createPaymentQuoteId,
    });
  } else if (url.pathname === "/payments/copay/followup") {
    response = await handleCopayFollowUpHttpRequest(request, {
      paymentProvider: dependencies.paymentProvider,
      deliveryProvider: dependencies.provider,
      store: dependencies.store,
      now: dependencies.now,
      createPaymentQuoteId: dependencies.createPaymentQuoteId,
      createResultId: dependencies.createResultId,
    });
  } else if (
    url.pathname === "/webhooks/agentphone" ||
    url.pathname === "/webhooks/sms"
  ) {
    response = await handleAgentPhoneWebhookRequest(request, {
      secret: dependencies.env.AGENTPHONE_WEBHOOK_SECRET,
      processedWebhookIds: dependencies.processedAgentPhoneWebhookIds,
      now: dependencies.now,
    });
  } else if (url.pathname === "/webhooks/stripe") {
    response = await handleStripeWebhookRequest(request, {
      secret: dependencies.env.STRIPE_WEBHOOK_SECRET,
      processedWebhookIds: dependencies.processedStripeWebhookIds,
      deliveryProvider: dependencies.provider,
      store: dependencies.store,
      now: dependencies.now,
      createResultId: dependencies.createResultId,
    });
  } else {
    response = jsonResponse(
      {
        error: "not_found",
        message:
          "Use POST /followups, POST /payments/copay, POST /payments/copay/followup, POST /webhooks/agentphone, POST /webhooks/stripe, or GET /health",
      },
      404,
    );
  }

  return withCorsHeaders(response, request, corsAllowedOrigins);
}

export function loadLocalEnvFile(
  filePath = findLocalEnvFile() ?? resolve(process.cwd(), ".env.local"),
): void {
  let contents: string;
  try {
    contents = readFileSync(filePath, "utf8");
  } catch {
    return;
  }

  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();
    if (key && process.env[key] === undefined) {
      process.env[key] = unquoteEnvValue(value);
    }
  }
}

function findLocalEnvFile(startDir = process.cwd()): string | undefined {
  let currentDir = startDir;
  const root = parse(currentDir).root;

  while (true) {
    const candidate = join(currentDir, ".env.local");
    if (existsSync(candidate)) {
      return candidate;
    }

    if (currentDir === root) {
      return undefined;
    }

    currentDir = dirname(currentDir);
  }
}

function createProviderFromEnv(env: FollowUpServiceEnv): DeliveryProvider {
  if (env.FOLLOWUP_DELIVERY_PROVIDER === "mock") {
    return new MockDeliveryProvider();
  }

  return createFollowUpDeliveryProvider(readFollowUpServiceConfig(env));
}

function createPaymentProviderFromEnv(env: FollowUpServiceEnv): PaymentProvider {
  if (env.FOLLOWUP_PAYMENT_PROVIDER !== "stripe") {
    return new MockPaymentProvider();
  }

  return createPaymentProvider({ stripe: readStripePaymentConfig(env) });
}

function createStoreFromEnv(env: FollowUpServiceEnv): FollowUpStore {
  if (env.FOLLOWUP_STORE_PROVIDER === "supabase") {
    return createSupabaseFollowUpStoreFromEnv(env);
  }

  return new MemoryFollowUpStore();
}

async function toWebRequest(request: IncomingMessage): Promise<Request> {
  const host = request.headers.host ?? "localhost";
  const url = new URL(request.url ?? "/", `http://${host}`);
  const body = await readRequestBody(request);

  return new Request(url, {
    method: request.method,
    headers: toWebHeaders(request),
    body: body.length > 0 ? toArrayBuffer(body) : undefined,
  });
}

function toWebHeaders(request: IncomingMessage): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    } else if (value !== undefined) {
      headers.set(key, value);
    }
  }
  return headers;
}

async function readRequestBody(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function writeNodeResponse(
  nodeResponse: import("node:http").ServerResponse,
  response: Response,
): Promise<void> {
  nodeResponse.statusCode = response.status;
  response.headers.forEach((value, key) => {
    nodeResponse.setHeader(key, value);
  });

  const body = Buffer.from(await response.arrayBuffer());
  nodeResponse.end(body);
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseCorsAllowedOrigins(value: string | undefined): string[] {
  return value
    ? value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    : ["*"];
}

function withCorsHeaders(
  response: Response,
  request: Request,
  allowedOrigins: string[],
): Response {
  const headers = new Headers(response.headers);
  const requestOrigin = request.headers.get("origin");
  const allowedOrigin = resolveAllowedOrigin(requestOrigin, allowedOrigins);

  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type,Authorization,Stripe-Signature,X-Webhook-Id,X-Webhook-Signature,X-Webhook-Timestamp",
  );

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function resolveAllowedOrigin(
  requestOrigin: string | null,
  allowedOrigins: string[],
): string {
  if (allowedOrigins.includes("*")) {
    return "*";
  }

  if (requestOrigin && allowedOrigins.includes(requestOrigin)) {
    return requestOrigin;
  }

  return allowedOrigins[0] ?? "*";
}

function unquoteEnvValue(value: string): string {
  const quote = value[0];
  if (
    value.length >= 2 &&
    (quote === '"' || quote === "'") &&
    value[value.length - 1] === quote
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function toArrayBuffer(buffer: Buffer): ArrayBuffer {
  return buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
}

function shouldStartServer(): boolean {
  return import.meta.url === pathToFileURL(process.argv[1] ?? "").href;
}

if (shouldStartServer()) {
  loadLocalEnvFile();
  const port = Number(
    process.env.PORT ?? process.env.FOLLOWUP_SERVICE_PORT ?? 3002,
  );
  const server = createFollowUpServer();

  server.listen(port, () => {
    console.info(`followup-service listening on http://localhost:${port}`);
  });
}
