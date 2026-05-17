import type {
  DeliveryProvider,
  DeliveryProviderResult,
  EmailDeliveryInput,
  SmsDeliveryInput,
} from "./types";

export type AgentMailProviderConfig = {
  apiKey: string;
  inboxId: string;
  apiBaseUrl?: string;
  requestTimeoutMs?: number;
  fetch?: typeof fetch;
};

export class AgentMailProvider implements DeliveryProvider {
  readonly name = "agentmail";
  private readonly apiBaseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly config: AgentMailProviderConfig) {
    this.apiBaseUrl = config.apiBaseUrl ?? "https://api.agentmail.to/v0";
    this.fetchImpl = config.fetch ?? fetch;
  }

  async sendSms(_input: SmsDeliveryInput): Promise<DeliveryProviderResult> {
    throw new Error("AgentMail provider does not support SMS");
  }

  async sendEmail(input: EmailDeliveryInput): Promise<DeliveryProviderResult> {
    const timeoutMs = this.config.requestTimeoutMs ?? 10_000;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await this.fetchImpl(
        `${this.apiBaseUrl}/inboxes/${encodeURIComponent(
          this.config.inboxId,
        )}/messages/send`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            Authorization: `Bearer ${this.config.apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            to: input.to_email,
            subject: input.message.subject,
            text: input.message.text,
            ...(input.message.html ? { html: input.message.html } : {}),
          }),
        },
      );
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error(`AgentMail request timed out after ${timeoutMs}ms`);
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }

    const body = await parseJson(response);
    if (!response.ok) {
      throw new Error(providerErrorMessage("AgentMail", response.status, body));
    }

    return {
      provider: "agentmail",
      provider_message_id: extractMessageId(body),
    };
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
  if (typeof record.message_id === "string") {
    return record.message_id;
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
  if (typeof body === "object" && body !== null) {
    const message = (body as Record<string, unknown>).message;
    if (typeof message === "string") {
      return `${provider} ${status}: ${message}`;
    }
  }

  return `${provider} request failed with status ${status}`;
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
