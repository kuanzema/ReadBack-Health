import { AgentMailProvider } from "./providers/agentmail";
import { AgentPhoneProvider } from "./providers/agentphone";
import { ChannelDeliveryProvider } from "./providers/channel-provider";
import type { DeliveryProvider } from "./providers/types";
import { MockPaymentProvider } from "./payments/mock";
import { StripeInvoicePaymentProvider } from "./payments/stripe";
import type { PaymentProvider } from "./payments/types";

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
  stripe: {
    apiBaseUrl: string;
    publishableKey?: string;
    secretKey?: string;
    webhookSecret?: string;
    copayPriceId?: string;
    invoiceDaysUntilDue: number;
    requireTestMode: boolean;
  };
};

export type StripePaymentConfig = FollowUpServiceConfig["stripe"];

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
    stripe: readStripePaymentConfig(env),
  };
}

export function readStripePaymentConfig(
  env: FollowUpServiceEnv,
): StripePaymentConfig {
  return {
    apiBaseUrl:
      readOptional(env, "STRIPE_API_BASE_URL") ?? "https://api.stripe.com/v1",
    publishableKey: readOptional(env, "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"),
    secretKey: readOptional(env, "STRIPE_SECRET_KEY"),
    webhookSecret: readOptional(env, "STRIPE_WEBHOOK_SECRET"),
    copayPriceId: readOptional(env, "STRIPE_PRICE_ID_COPAY"),
    invoiceDaysUntilDue: readOptionalNumber(
      env,
      "STRIPE_INVOICE_DAYS_UNTIL_DUE",
      30,
    ),
    requireTestMode: readOptionalBoolean(env, "STRIPE_REQUIRE_TEST_MODE", true),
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

export function createPaymentProvider(
  config: { stripe: StripePaymentConfig },
  options: { fetch?: typeof fetch } = {},
): PaymentProvider {
  if (!config.stripe.secretKey) {
    return new MockPaymentProvider();
  }

  return new StripeInvoicePaymentProvider({
    secretKey: config.stripe.secretKey,
    apiBaseUrl: config.stripe.apiBaseUrl,
    invoiceDaysUntilDue: config.stripe.invoiceDaysUntilDue,
    requireTestMode: config.stripe.requireTestMode,
    fetch: options.fetch,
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

function readOptionalNumber(
  env: FollowUpServiceEnv,
  name: string,
  defaultValue: number,
): number {
  const value = readOptional(env, name);
  if (value === undefined) {
    return defaultValue;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new FollowUpConfigError(`Invalid number env var: ${name}`);
  }
  return parsed;
}

function readOptionalBoolean(
  env: FollowUpServiceEnv,
  name: string,
  defaultValue: boolean,
): boolean {
  const value = readOptional(env, name);
  if (value === undefined) {
    return defaultValue;
  }

  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }

  throw new FollowUpConfigError(`Invalid boolean env var: ${name}`);
}
