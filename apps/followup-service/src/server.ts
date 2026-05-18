import { createServer, type IncomingMessage, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  createFollowUpDeliveryProvider,
  readFollowUpServiceConfig,
  type FollowUpServiceEnv,
} from "./config";
import { handleAgentPhoneWebhookRequest } from "./agentphone-webhook";
import { handleFollowUpHttpRequest } from "./http-handler";
import type { PaymentLinkFetcher } from "./followup-service";
import { createPaymentLinkFetcherFromEnv } from "./payment-link";
import { MockDeliveryProvider } from "./providers/mock";
import type { DeliveryProvider } from "./providers/types";
import { MemoryFollowUpStore } from "./store/memory";
import type { FollowUpStore } from "./store/types";

export type FollowUpServerOptions = {
  env?: FollowUpServiceEnv;
  provider?: DeliveryProvider;
  store?: FollowUpStore;
  now?: () => Date;
  createResultId?: () => string;
  processedAgentPhoneWebhookIds?: Set<string>;
  paymentLinkFetcher?: PaymentLinkFetcher;
};

export function createFollowUpServer(
  options: FollowUpServerOptions = {},
): Server {
  const env = options.env ?? process.env;
  const store = options.store ?? new MemoryFollowUpStore();
  const provider = options.provider ?? createProviderFromEnv(env);
  const paymentLinkFetcher =
    options.paymentLinkFetcher ?? createPaymentLinkFetcherFromEnv(env);
  const processedAgentPhoneWebhookIds =
    options.processedAgentPhoneWebhookIds ?? new Set<string>();

  return createServer(async (nodeRequest, nodeResponse) => {
    try {
      const request = await toWebRequest(nodeRequest);
      const url = new URL(request.url);

      const response =
        request.method === "GET" && url.pathname === "/health"
          ? jsonResponse({ ok: true, service: "followup-service" }, 200)
          : url.pathname === "/followups"
            ? await handleFollowUpHttpRequest(request, {
                provider,
                store,
                now: options.now,
                createResultId: options.createResultId,
                paymentLinkFetcher,
              })
            : url.pathname === "/webhooks/agentphone" ||
                url.pathname === "/webhooks/sms"
              ? await handleAgentPhoneWebhookRequest(request, {
                  secret: env.AGENTPHONE_WEBHOOK_SECRET,
                  processedWebhookIds: processedAgentPhoneWebhookIds,
                  now: options.now,
                })
            : jsonResponse(
                {
                  error: "not_found",
                  message:
                    "Use POST /followups, POST /webhooks/agentphone, or GET /health",
                },
                404,
              );

      await writeNodeResponse(nodeResponse, response);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unexpected server error";
      await writeNodeResponse(
        nodeResponse,
        jsonResponse({ error: "server_error", message }, 500),
      );
    }
  });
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
  const port = Number(process.env.FOLLOWUP_SERVICE_PORT ?? 3002);
  const server = createFollowUpServer();

  server.listen(port, () => {
    console.info(`followup-service listening on http://localhost:${port}`);
  });
}
