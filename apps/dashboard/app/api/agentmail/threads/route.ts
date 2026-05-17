import { NextResponse, type NextRequest } from "next/server";

import {
  isAgentMailRequestError,
  isMissingEnvError,
  listThreads,
  type FolderKey,
} from "@/lib/agentmail";

export async function GET(request: NextRequest) {
  const folderParam = request.nextUrl.searchParams.get("folder");
  const folder: FolderKey = folderParam === "sent" ? "sent" : "inbox";
  const cursor = request.nextUrl.searchParams.get("cursor") ?? undefined;

  try {
    const result = await listThreads({ folder, cursor });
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
