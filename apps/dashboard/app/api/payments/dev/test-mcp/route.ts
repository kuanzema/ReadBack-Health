import { NextResponse } from "next/server";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const runtime = "nodejs";

// Dev-only: opens an MCP session to PaySponge with the patient API key and
// lists tools. Used to verify the SDK + transport + auth + env wiring works
// end-to-end before triggering a real transfer (which costs USDC).
export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const apiKey = process.env.PAYSPONGE_PATIENT_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "missing_env", envVar: "PAYSPONGE_PATIENT_API_KEY" },
      { status: 503 },
    );
  }

  const mcpUrl = new URL(
    process.env.PAYSPONGE_MCP_URL ?? "https://api.wallet.paysponge.com/mcp",
  );
  const client = new Client(
    { name: "readback-dashboard-mcp-test", version: "0.1.0" },
    { capabilities: {} },
  );
  const transport = new StreamableHTTPClientTransport(mcpUrl, {
    requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
  });

  try {
    await client.connect(transport);
    const list = await client.listTools();
    const transferTool = list.tools.find((t) => t.name === "transfer");
    return NextResponse.json({
      ok: true,
      serverInfo: client.getServerVersion?.() ?? null,
      toolCount: list.tools.length,
      tools: list.tools.map((t) => t.name).sort(),
      transferTool: transferTool
        ? { name: transferTool.name, description: transferTool.description?.slice(0, 120) }
        : null,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  } finally {
    try {
      await client.close();
    } catch {
      /* best-effort */
    }
  }
}
