import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";

import {
  isAgentMailRequestError,
  isMissingEnvError,
  replyToLastMessage,
} from "@/lib/agentmail";

interface ReplyBody {
  text?: unknown;
  lastMessageId?: unknown;
}

interface Context {
  params: Promise<{ threadId: string }>;
}

export async function POST(request: NextRequest, context: Context) {
  const { threadId } = await context.params;

  let body: ReplyBody;
  try {
    body = (await request.json()) as ReplyBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const text = typeof body.text === "string" ? body.text : "";
  const lastMessageId =
    typeof body.lastMessageId === "string" ? body.lastMessageId : "";

  if (!text.trim()) {
    return NextResponse.json(
      { error: "validation", message: "Reply body is required" },
      { status: 400 },
    );
  }
  if (!lastMessageId) {
    return NextResponse.json(
      { error: "validation", message: "lastMessageId is required" },
      { status: 400 },
    );
  }

  try {
    const result = await replyToLastMessage({
      threadId,
      lastMessageId,
      text,
    });
    revalidatePath("/inbox", "layout");
    revalidatePath(`/inbox/${threadId}`);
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
