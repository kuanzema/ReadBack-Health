import { sendFollowUp, FollowUpValidationError } from "./followup-service";
import type { SendFollowUpDependencies } from "./followup-service";

export type FollowUpHttpHandlerDependencies = SendFollowUpDependencies;

export async function handleFollowUpHttpRequest(
  request: Request,
  dependencies: FollowUpHttpHandlerDependencies,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse(
      { error: "method_not_allowed", message: "Use POST /followups" },
      { status: 405 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: "invalid_json", message: "Request body must be valid JSON" },
      { status: 400 },
    );
  }

  try {
    const result = await sendFollowUp(body, dependencies);
    const status = result.status === "failed" ? 502 : 200;
    return jsonResponse({ result }, { status });
  } catch (error) {
    if (error instanceof FollowUpValidationError) {
      return jsonResponse(
        {
          error: "invalid_followup_request",
          message: error.message,
        },
        { status: 400 },
      );
    }

    throw error;
  }
}

function jsonResponse(body: unknown, init: ResponseInit): Response {
  return new Response(JSON.stringify(body), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });
}
