import "server-only";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { MissingEnvError } from "@readback/paysponge";

const MCP_URL = new URL(
  process.env.PAYSPONGE_MCP_URL ?? "https://api.wallet.paysponge.com/mcp",
);

const CLIENT_INFO = { name: "readback-dashboard", version: "0.1.0" } as const;

export class PaySpongeMcpError extends Error {
  constructor(message: string, public readonly cause?: unknown) {
    super(message);
    this.name = "PaySpongeMcpError";
  }
}

export interface TransferInput {
  chain: "solana" | "base" | "tempo" | "ethereum" | "arbitrum-one" | "polygon" | "monad";
  to: string;
  amount: string;
  token?: string;
}

export interface TransferResult {
  /** Raw text response from PaySponge (typically a confirmation with txid). */
  text: string;
  /** Structured result if PaySponge returned JSON in the content. */
  structured?: unknown;
  /** Detected transaction signature/hash if PaySponge included one. */
  txSignature?: string;
}

function resolveApiKey(): string {
  const key = process.env.PAYSPONGE_PATIENT_API_KEY;
  if (!key) throw new MissingEnvError("PAYSPONGE_PATIENT_API_KEY");
  return key;
}

/// Opens a short-lived MCP client to the patient wallet's PaySponge endpoint
/// and invokes the `transfer` tool. Returns the raw text and an extracted
/// txid when one is present in the response.
export async function paySpongeTransfer(input: TransferInput): Promise<TransferResult> {
  const apiKey = resolveApiKey();
  const client = new Client(CLIENT_INFO, { capabilities: {} });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    requestInit: {
      headers: { Authorization: `Bearer ${apiKey}` },
    },
  });

  try {
    await client.connect(transport);
    const response = await client.callTool({
      name: "transfer",
      arguments: {
        chain: input.chain,
        to: input.to,
        amount: input.amount,
        token: input.token ?? "USDC",
      },
    });

    if (response.isError) {
      const text = extractText(response.content);
      throw new PaySpongeMcpError(text || "PaySponge transfer failed", response);
    }

    const text = extractText(response.content);
    const structured = response.structuredContent;
    return {
      text,
      structured,
      txSignature: extractSignature(text, structured),
    };
  } catch (err) {
    if (err instanceof PaySpongeMcpError) throw err;
    throw new PaySpongeMcpError(
      err instanceof Error ? err.message : "PaySponge MCP request failed",
      err,
    );
  } finally {
    try {
      await client.close();
    } catch {
      /* best-effort cleanup */
    }
  }
}

function extractText(content: unknown): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (typeof part === "object" && part && "type" in part && (part as { type: string }).type === "text" && "text" in part ? String((part as { text: string }).text) : ""))
    .filter(Boolean)
    .join("\n");
}

function extractSignature(text: string, structured: unknown): string | undefined {
  // Solana signatures are base58 86-88 chars; EVM hashes are 0x + 64 hex.
  const txMatch = text.match(/\b(0x[0-9a-fA-F]{64}|[1-9A-HJ-NP-Za-km-z]{86,88})\b/);
  if (txMatch) return txMatch[1];
  if (structured && typeof structured === "object") {
    const obj = structured as Record<string, unknown>;
    for (const key of ["txSignature", "signature", "txHash", "transaction_hash", "tx_hash"]) {
      const v = obj[key];
      if (typeof v === "string" && v.length >= 32) return v;
    }
  }
  return undefined;
}
