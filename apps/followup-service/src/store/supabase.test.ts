import { describe, expect, it } from "vitest";

import sentResult from "../../../../packages/contracts/examples/followup-result.sent.json";
import paymentQuote from "../../../../packages/contracts/examples/payment-quote.link-created.json";
import {
  FollowUpResultSchema,
  PaymentQuoteSchema,
  type PaymentQuote,
} from "@readback/contracts";
import {
  SupabaseFollowUpStore,
  SupabaseFollowUpStoreError,
  createSupabaseFollowUpStoreFromEnv,
  type SupabaseFollowUpClient,
} from "./supabase";

describe("SupabaseFollowUpStore", () => {
  it("claims a follow-up idempotency key once and returns the saved result", async () => {
    const client = new FakeSupabaseClient();
    const store = new SupabaseFollowUpStore({
      url: "https://supabase.test",
      serviceRoleKey: "service-role",
      client: client as unknown as SupabaseFollowUpClient,
    });
    const result = FollowUpResultSchema.parse(sentResult);

    await expect(store.claimIdempotencyKey(result.idempotency_key)).resolves.toEqual({
      claimed: true,
    });
    await store.saveFollowUpResult(result);

    await expect(store.claimIdempotencyKey(result.idempotency_key)).resolves.toEqual({
      claimed: false,
      existingResult: result,
    });
    await expect(store.getFollowUpResultByKey(result.idempotency_key)).resolves.toEqual(
      result,
    );
  });

  it("stores payment quotes and updates them by provider invoice id", async () => {
    const client = new FakeSupabaseClient();
    const store = new SupabaseFollowUpStore({
      url: "https://supabase.test",
      serviceRoleKey: "service-role",
      client: client as unknown as SupabaseFollowUpClient,
    });
    const quote = PaymentQuoteSchema.parse(paymentQuote);
    const key = "pat_emily_carter:appt_123:copay:2500:USD";

    await expect(store.claimPaymentQuoteKey(key)).resolves.toEqual({
      claimed: true,
    });
    await store.savePaymentQuote(key, quote);

    await expect(store.claimPaymentQuoteKey(key)).resolves.toEqual({
      claimed: false,
      existingQuote: quote,
    });

    const updated = await store.updatePaymentQuoteByProviderPaymentId("in_test_123", {
      status: "paid",
      payment_status: "paid",
      amount_paid_cents: 2500,
      paid_at: "2026-05-17T17:04:10.000Z",
    });

    expect(updated).toMatchObject({
      status: "paid",
      payment_status: "paid",
      amount_paid_cents: 2500,
      paid_at: "2026-05-17T17:04:10.000Z",
    });
    await expect(store.getPaymentQuoteByKey(key)).resolves.toMatchObject({
      status: "paid",
      payment_status: "paid",
    } satisfies Partial<PaymentQuote>);
  });

  it("propagates Supabase write errors", async () => {
    const client = new FakeSupabaseClient();
    client.nextError = { message: "database unavailable" };
    const store = new SupabaseFollowUpStore({
      url: "https://supabase.test",
      serviceRoleKey: "service-role",
      client: client as unknown as SupabaseFollowUpClient,
    });

    await expect(store.claimIdempotencyKey("key-1")).rejects.toThrow(
      SupabaseFollowUpStoreError,
    );
  });

  it("requires Supabase env when configured from env", () => {
    expect(() =>
      createSupabaseFollowUpStoreFromEnv({
        SUPABASE_URL: "https://supabase.test",
      }),
    ).toThrow("SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY");
  });
});

type FakeRow = Record<string, unknown>;

class FakeSupabaseClient {
  readonly tables = new Map<string, Map<string, FakeRow>>();
  nextError: { code?: string; message: string } | undefined;

  from(table: string) {
    if (!this.tables.has(table)) {
      this.tables.set(table, new Map());
    }
    return new FakeTable(this, table);
  }

  takeError() {
    const error = this.nextError;
    this.nextError = undefined;
    return error;
  }
}

class FakeTable {
  constructor(
    private readonly client: FakeSupabaseClient,
    private readonly table: string,
  ) {}

  async insert(value: unknown) {
    const error = this.client.takeError();
    if (error) {
      return { data: null, error };
    }

    const row = value as FakeRow;
    const key = this.primaryKey(row);
    const rows = this.rows();
    if (rows.has(key)) {
      return { data: null, error: { code: "23505", message: "duplicate key" } };
    }

    rows.set(key, { ...row });
    return { data: null, error: null };
  }

  async upsert(value: unknown) {
    const error = this.client.takeError();
    if (error) {
      return { data: null, error };
    }

    const row = value as FakeRow;
    const key = this.primaryKey(row);
    this.rows().set(key, { ...this.rows().get(key), ...row });
    return { data: null, error: null };
  }

  select() {
    return new FakeSelect(this.client, this.table);
  }

  private rows() {
    return this.client.tables.get(this.table)!;
  }

  private primaryKey(row: FakeRow): string {
    const key = row.idempotency_key;
    if (typeof key !== "string") {
      throw new Error(`Fake table ${this.table} row missing idempotency_key`);
    }
    return key;
  }
}

class FakeSelect {
  private filters: Array<[string, unknown]> = [];

  constructor(
    private readonly client: FakeSupabaseClient,
    private readonly table: string,
  ) {}

  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }

  async maybeSingle() {
    const error = this.client.takeError();
    if (error) {
      return { data: null, error };
    }

    const rows = Array.from(this.client.tables.get(this.table)?.values() ?? []);
    const found =
      rows.find((row) =>
        this.filters.every(([column, value]) => row[column] === value),
      ) ?? null;
    return { data: found, error: null };
  }
}
