import type {
  DeliveryProvider,
  DeliveryProviderResult,
  EmailDeliveryInput,
  SmsDeliveryInput,
} from "./types";

export type AgentPhoneProviderConfig = {
  apiKey: string;
  agentId: string;
  numberId?: string;
  apiBaseUrl?: string;
  requestTimeoutMs?: number;
  fetch?: typeof fetch;
};

export class AgentPhoneProvider implements DeliveryProvider {
  readonly name = "agentphone";
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: AgentPhoneProviderConfig) {
    this.apiBaseUrl = config.apiBaseUrl ?? "https://api.agentphone.ai/v1";
    this.fetchImpl = config.fetch ?? fetch;
  }

  async sendSms(input: SmsDeliveryInput): Promise<DeliveryProviderResult> {
    const timeoutMs = this.config.requestTimeoutMs ?? 10_000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.apiBaseUrl}/messages`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          agent_id: this.config.agentId,
          to_number: input.to_number,
          body: input.message.text,
          ...(this.config.numberId ? { number_id: this.config.numberId } : {}),
        }),
      });
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error(`AgentPhone request timed out after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    const body = await parseJson(response);
    if (!response.ok) {
      throw new Error(providerErrorMessage("AgentPhone", response.status, body));
    }

    return {
      provider: "agentphone",
      provider_message_id: extractMessageId(body),
    };
  }

  async sendEmail(_input: EmailDeliveryInput): Promise<DeliveryProviderResult> {
    throw new Error("AgentPhone provider does not support email");
  }
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    return { message: text };
  }
}

function extractMessageId(body: unknown): string | undefined {
  if (typeof body !== "object" || body === null) {
    return undefined;
  }

  const record = body as Record<string, unknown>;
  const data = record.data;
  if (typeof record.id === "string") {
    return record.id;
  }
  if (typeof data === "object" && data !== null && typeof (data as Record<string, unknown>).id === "string") {
    return (data as Record<string, string>).id;
  }

  return undefined;
}

function providerErrorMessage(
  provider: string,
  status: number,
  body: unknown,
): string {
  const message = extractErrorMessage(body);
  if (message) {
    return `${provider} ${status}: ${message}`;
  }

  if (status === 403) {
    return `${provider} 403: forbidden. Verify API key access, agent/number ownership, and outbound SMS/10DLC registration.`;
  }

  return `${provider} request failed with status ${status}`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function extractErrorMessage(body: unknown): string | undefined {
  if (typeof body === "string") {
    return body;
  }
  if (typeof body !== "object" || body === null) {
    return undefined;
  }

  const record = body as Record<string, unknown>;
  if (typeof record.message === "string") {
    return record.message;
  }
  if (typeof record.error === "string") {
    return record.error;
  }
  if (typeof record.error === "object" && record.error !== null) {
    const error = record.error as Record<string, unknown>;
    if (typeof error.message === "string") {
      return error.message;
    }
    if (typeof error.code === "string") {
      return error.code;
    }
  }

  return undefined;
}
