import { createClient } from "@supabase/supabase-js";
import {
  FollowUpResultSchema,
  PaymentQuoteSchema,
  type FollowUpResult,
  type PaymentQuote,
} from "@readback/contracts";
import type { FollowUpServiceEnv } from "../config";
import type {
  FollowUpStore,
  IdempotencyClaim,
  PaymentQuoteClaim,
} from "./types";

type SupabaseError = {
  code?: string;
  message: string;
};

type SupabaseResult<T> = {
  data: T | null;
  error: SupabaseError | null;
};

type SupabaseFilterBuilder<T> = {
  eq(column: string, value: unknown): SupabaseFilterBuilder<T>;
  maybeSingle(): PromiseLike<SupabaseResult<T>>;
};

type SupabaseTableBuilder = {
  insert(value: unknown): PromiseLike<SupabaseResult<unknown>>;
  upsert(
    value: unknown,
    options?: { onConflict?: string },
  ): PromiseLike<SupabaseResult<unknown>>;
  select<T = unknown>(columns?: string): SupabaseFilterBuilder<T>;
};

export type SupabaseFollowUpClient = {
  from(table: string): SupabaseTableBuilder;
};

export type SupabaseFollowUpStoreConfig = {
  url: string;
  serviceRoleKey: string;
  client?: SupabaseFollowUpClient;
};

type FollowUpResultRow = {
  result: unknown;
};

type PaymentQuoteRow = {
  idempotency_key: string;
  quote: unknown;
};

export class SupabaseFollowUpStoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SupabaseFollowUpStoreError";
  }
}

export class SupabaseFollowUpStore implements FollowUpStore {
  private readonly client: SupabaseFollowUpClient;

  constructor(config: SupabaseFollowUpStoreConfig) {
    this.client =
      config.client ??
      (createClient(config.url, config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }) as unknown as SupabaseFollowUpClient);
  }

  async claimIdempotencyKey(idempotencyKey: string): Promise<IdempotencyClaim> {
    const claimed = await this.claimKey(idempotencyKey, "followup_result");
    if (claimed) {
      return { claimed: true };
    }

    return {
      claimed: false,
      existingResult: await this.getFollowUpResultByKey(idempotencyKey),
    };
  }

  async saveFollowUpResult(result: FollowUpResult): Promise<void> {
    await this.ensureKey(result.idempotency_key, "followup_result");
    await this.upsert("followup_results", {
      idempotency_key: result.idempotency_key,
      result_id: result.result_id,
      patient_id: result.patient_id,
      appointment_id: result.appointment_id,
      result,
      created_at: result.created_at,
      sent_at: result.sent_at,
    });
  }

  async getFollowUpResultByKey(
    idempotencyKey: string,
  ): Promise<FollowUpResult | undefined> {
    const row = await this.selectMaybeOne<FollowUpResultRow>(
      "followup_results",
      "result",
      "idempotency_key",
      idempotencyKey,
    );
    return row ? FollowUpResultSchema.parse(row.result) : undefined;
  }

  async claimPaymentQuoteKey(
    idempotencyKey: string,
  ): Promise<PaymentQuoteClaim> {
    const claimed = await this.claimKey(idempotencyKey, "payment_quote");
    if (claimed) {
      return { claimed: true };
    }

    return {
      claimed: false,
      existingQuote: await this.getPaymentQuoteByKey(idempotencyKey),
    };
  }

  async savePaymentQuote(
    idempotencyKey: string,
    quote: PaymentQuote,
  ): Promise<void> {
    await this.ensureKey(idempotencyKey, "payment_quote");
    await this.upsert("followup_payment_quotes", {
      idempotency_key: idempotencyKey,
      payment_quote_id: quote.payment_quote_id,
      patient_id: quote.patient_id,
      appointment_id: quote.appointment_id,
      status: quote.status,
      payment_status: quote.payment_status,
      amount_due_cents: quote.copay_cents,
      amount_paid_cents: quote.amount_paid_cents ?? 0,
      currency: quote.currency,
      payment_url: quote.payment_url,
      provider: quote.provider,
      provider_payment_id: quote.provider_payment_id,
      provider_customer_id: quote.provider_customer_id,
      quote,
      created_at: quote.created_at,
      paid_at: quote.paid_at,
      updated_at: new Date().toISOString(),
    });
  }

  async getPaymentQuoteByKey(
    idempotencyKey: string,
  ): Promise<PaymentQuote | undefined> {
    const row = await this.selectMaybeOne<PaymentQuoteRow>(
      "followup_payment_quotes",
      "idempotency_key, quote",
      "idempotency_key",
      idempotencyKey,
    );
    return row ? PaymentQuoteSchema.parse(row.quote) : undefined;
  }

  async updatePaymentQuoteByProviderPaymentId(
    providerPaymentId: string,
    patch: Partial<PaymentQuote>,
  ): Promise<PaymentQuote | undefined> {
    const row = await this.selectMaybeOne<PaymentQuoteRow>(
      "followup_payment_quotes",
      "idempotency_key, quote",
      "provider_payment_id",
      providerPaymentId,
    );
    if (!row) {
      return undefined;
    }

    const existing = PaymentQuoteSchema.parse(row.quote);
    const updated = PaymentQuoteSchema.parse({ ...existing, ...patch });
    await this.savePaymentQuote(row.idempotency_key, updated);
    return updated;
  }

  private async claimKey(
    idempotencyKey: string,
    kind: "followup_result" | "payment_quote",
  ): Promise<boolean> {
    const { error } = await this.client
      .from("followup_idempotency_keys")
      .insert({ idempotency_key: idempotencyKey, kind });
    if (!error) {
      return true;
    }
    if (error.code === "23505") {
      return false;
    }

    throw new SupabaseFollowUpStoreError(
      `Supabase idempotency claim failed: ${error.message}`,
    );
  }

  private async ensureKey(
    idempotencyKey: string,
    kind: "followup_result" | "payment_quote",
  ): Promise<void> {
    await this.upsert("followup_idempotency_keys", {
      idempotency_key: idempotencyKey,
      kind,
    });
  }

  private async upsert(table: string, value: unknown): Promise<void> {
    const { error } = await this.client
      .from(table)
      .upsert(value, { onConflict: "idempotency_key" });
    if (error) {
      throw new SupabaseFollowUpStoreError(
        `Supabase ${table} upsert failed: ${error.message}`,
      );
    }
  }

  private async selectMaybeOne<T>(
    table: string,
    columns: string,
    column: string,
    value: unknown,
  ): Promise<T | undefined> {
    const { data, error } = await this.client
      .from(table)
      .select<T>(columns)
      .eq(column, value)
      .maybeSingle();
    if (error) {
      throw new SupabaseFollowUpStoreError(
        `Supabase ${table} select failed: ${error.message}`,
      );
    }

    return data ?? undefined;
  }
}

export function createSupabaseFollowUpStoreFromEnv(
  env: FollowUpServiceEnv,
): SupabaseFollowUpStore {
  const url = readRequired(env, "SUPABASE_URL");
  const serviceRoleKey =
    readOptional(env, "SUPABASE_SERVICE_ROLE_KEY") ??
    readOptional(env, "SUPABASE_SECRET_KEY");
  if (!serviceRoleKey) {
    throw new SupabaseFollowUpStoreError(
      "Missing required env var: SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY",
    );
  }

  return new SupabaseFollowUpStore({ url, serviceRoleKey });
}

function readRequired(env: FollowUpServiceEnv, name: string): string {
  const value = readOptional(env, name);
  if (!value) {
    throw new SupabaseFollowUpStoreError(`Missing required env var: ${name}`);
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
