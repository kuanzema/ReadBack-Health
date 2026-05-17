import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { FollowUpServiceEnv } from "./config";
import { MockPaymentProvider } from "./payments/mock";
import { MockDeliveryProvider } from "./providers/mock";
import {
  createFollowUpServer,
  handleFollowUpServerRequest,
  loadLocalEnvFile,
} from "./server";
import { MemoryFollowUpStore } from "./store/memory";

describe("createFollowUpServer", () => {
  const envKeysToClear = [
    "FOLLOWUP_DELIVERY_PROVIDER",
    "AGENTPHONE_API_KEY",
    "AGENTPHONE_AGENT_ID",
    "AGENTMAIL_API_KEY",
    "AGENTMAIL_INBOX_ID",
    "STRIPE_WEBHOOK_SECRET",
    "FOLLOWUP_STORE_PROVIDER",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
  ];

  afterEach(() => {
    for (const key of envKeysToClear) {
      delete process.env[key];
    }
  });

  it("creates a Node HTTP server without binding a socket", () => {
    const server = createFollowUpServer({
      env: { FOLLOWUP_DELIVERY_PROVIDER: "mock" },
    });

    expect(server.listening).toBe(false);
    expect(typeof server.listen).toBe("function");
    server.close();
  });

  it("can enable Stripe payments while delivery stays mocked", () => {
    const server = createFollowUpServer({
      env: {
        FOLLOWUP_DELIVERY_PROVIDER: "mock",
        FOLLOWUP_PAYMENT_PROVIDER: "stripe",
        STRIPE_SECRET_KEY: "sk_test_123",
      },
    });

    expect(server.listening).toBe(false);
    server.close();
  });

  it("requires Supabase credentials when Supabase persistence is enabled", () => {
    expect(() =>
      createFollowUpServer({
        env: {
          FOLLOWUP_DELIVERY_PROVIDER: "mock",
          FOLLOWUP_STORE_PROVIDER: "supabase",
          SUPABASE_URL: "https://supabase.test",
        },
      }),
    ).toThrow("SUPABASE_SERVICE_ROLE_KEY or SUPABASE_SECRET_KEY");
  });

  it("responds to health checks and CORS preflight for browser dashboards", async () => {
    const dependencies = testRequestDependencies({
      env: {
        FOLLOWUP_DELIVERY_PROVIDER: "mock",
        CORS_ALLOWED_ORIGINS: "https://dashboard.example.test",
      },
    });

    const health = await handleFollowUpServerRequest(
      new Request("http://followup.local/health", {
        headers: { Origin: "https://dashboard.example.test" },
      }),
      dependencies,
    );
    const preflight = await handleFollowUpServerRequest(
      new Request("http://followup.local/payments/copay/followup", {
        method: "OPTIONS",
        headers: {
          Origin: "https://dashboard.example.test",
          "Access-Control-Request-Method": "POST",
        },
      }),
      dependencies,
    );

    expect(health.status).toBe(200);
    expect(health.headers.get("access-control-allow-origin")).toBe(
      "https://dashboard.example.test",
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-methods")).toContain(
      "POST",
    );
  });

  it("routes Stripe webhooks through the HTTP server", async () => {
    const response = await handleFollowUpServerRequest(
      new Request("http://followup.local/webhooks/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "evt_test_1",
          type: "customer.created",
          data: { object: { id: "cus_test_1" } },
        }),
      }),
      testRequestDependencies({
        env: { FOLLOWUP_DELIVERY_PROVIDER: "mock" },
      }),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      duplicate: false,
      handled: false,
      event_id: "evt_test_1",
    });
  });

  it("loads .env.local-style files without overwriting existing env", () => {
    const dir = mkdtempSync(join(tmpdir(), "followup-env-"));
    const filePath = join(dir, ".env.local");
    process.env.AGENTPHONE_API_KEY = "existing_phone_key";
    writeFileSync(
      filePath,
      [
        "FOLLOWUP_DELIVERY_PROVIDER=mock",
        "AGENTPHONE_API_KEY=file_phone_key",
        "AGENTPHONE_AGENT_ID='agent_from_file'",
        'AGENTMAIL_API_KEY="mail_from_file"',
        "AGENTMAIL_INBOX_ID=markma@agentmail.to",
      ].join("\n"),
    );

    loadLocalEnvFile(filePath);
    rmSync(dir, { recursive: true, force: true });

    expect(process.env.FOLLOWUP_DELIVERY_PROVIDER).toBe("mock");
    expect(process.env.AGENTPHONE_API_KEY).toBe("existing_phone_key");
    expect(process.env.AGENTPHONE_AGENT_ID).toBe("agent_from_file");
    expect(process.env.AGENTMAIL_API_KEY).toBe("mail_from_file");
    expect(process.env.AGENTMAIL_INBOX_ID).toBe("markma@agentmail.to");
  });
});

function testRequestDependencies(options: { env: FollowUpServiceEnv }) {
  return {
    env: options.env,
    provider: new MockDeliveryProvider(),
    paymentProvider: new MockPaymentProvider(),
    store: new MemoryFollowUpStore(),
  };
}
