import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import {
  isAgentMailRequestError,
  isMissingEnvError,
  sendMessage,
} from "@/lib/agentmail";

interface SendBody {
  to?: unknown;
  subject?: unknown;
  text?: unknown;
}

export async function POST(request: NextRequest) {
  let body: SendBody;
  try {
    body = (await request.json()) as SendBody;
  } catch {
    return NextResponse.json(
      { error: "invalid_json" },
      { status: 400 },
    );
  }

  const to = parseRecipients(body.to);
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const text = typeof body.text === "string" ? body.text : "";

  if (to.length === 0) {
    return NextResponse.json(
      { error: "validation", message: "At least one recipient is required" },
      { status: 400 },
    );
  }
  if (!subject) {
    return NextResponse.json(
      { error: "validation", message: "Subject is required" },
      { status: 400 },
    );
  }
  if (!text.trim()) {
    return NextResponse.json(
      { error: "validation", message: "Message body is required" },
      { status: 400 },
    );
  }

  try {
    const result = await sendMessage({ to, subject, text });
    revalidatePath("/inbox", "layout");
    return NextResponse.json(result);
  } catch (err) {
    if (isMissingEnvError(err)) {
      return NextResponse.json(
        { error: "missing_env", envVar: err.envVar },
        { status: 503 },
      );
    }
    if (isAgentMailRequestError(err)) {
      return NextResponse.json(
        { error: "agentmail_error", message: err.message },
        { status: err.status },
      );
    }
    throw err;
  }
}

function parseRecipients(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((v): v is string => typeof v === "string")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return [];
}
