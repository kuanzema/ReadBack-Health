import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createFollowUpServer, loadLocalEnvFile } from "./server";

describe("createFollowUpServer", () => {
  const envKeysToClear = [
    "FOLLOWUP_DELIVERY_PROVIDER",
    "AGENTPHONE_API_KEY",
    "AGENTPHONE_AGENT_ID",
    "AGENTMAIL_API_KEY",
    "AGENTMAIL_INBOX_ID",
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
