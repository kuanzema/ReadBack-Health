import { AgentMailProvider } from "./providers/agentmail";
import { AgentPhoneProvider } from "./providers/agentphone";
import { ChannelDeliveryProvider } from "./providers/channel-provider";
import type { DeliveryProvider } from "./providers/types";

export type FollowUpServiceEnv = Record<string, string | undefined>;

export type FollowUpServiceConfig = {
  agentPhone: {
    apiBaseUrl: string;
    apiKey: string;
    agentId: string;
    numberId?: string;
  };
  agentMail: {
    apiBaseUrl: string;
    apiKey: string;
    inboxId: string;
  };
};

export class FollowUpConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FollowUpConfigError";
  }
}

export function readFollowUpServiceConfig(
  env: FollowUpServiceEnv,
): FollowUpServiceConfig {
  return {
    agentPhone: {
      apiBaseUrl:
        readOptional(env, "AGENTPHONE_API_BASE_URL") ??
        "https://api.agentphone.ai/v1",
      apiKey: readRequired(env, "AGENTPHONE_API_KEY"),
      agentId: readRequired(env, "AGENTPHONE_AGENT_ID"),
      numberId: readOptional(env, "AGENTPHONE_NUMBER_ID"),
    },
    agentMail: {
      apiBaseUrl:
        readOptional(env, "AGENTMAIL_API_BASE_URL") ??
        "https://api.agentmail.to/v0",
      apiKey: readRequired(env, "AGENTMAIL_API_KEY"),
      inboxId: readRequired(env, "AGENTMAIL_INBOX_ID"),
    },
  };
}

export function createFollowUpDeliveryProvider(
  config: FollowUpServiceConfig,
  options: { fetch?: typeof fetch } = {},
): DeliveryProvider {
  return new ChannelDeliveryProvider({
    smsProvider: new AgentPhoneProvider({
      ...config.agentPhone,
      fetch: options.fetch,
    }),
    emailProvider: new AgentMailProvider({
      ...config.agentMail,
      fetch: options.fetch,
    }),
  });
}

function readRequired(env: FollowUpServiceEnv, name: string): string {
  const value = readOptional(env, name);
  if (!value) {
    throw new FollowUpConfigError(`Missing required env var: ${name}`);
  }
  return value;
}

function readOptional(
  env: FollowUpServiceEnv,
  name: string,
): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}
