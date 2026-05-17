import { NextResponse, type NextRequest } from "next/server";

import { logCallEvent } from "@/lib/patient-store";
import { verifyVoiceToolToken } from "@/lib/voice-auth";

interface TransferBody {
  call_id?: string;
  patient_id?: string;
  reason?: string;
}

export async function POST(request: NextRequest) {
  const unauthorized = verifyVoiceToolToken(request);
  if (unauthorized) return unauthorized;

  const target = process.env.AGENTPHONE_TRANSFER_TO_NUMBER;
  const label = process.env.AGENTPHONE_TRANSFER_TO_LABEL ?? "Care team";

  if (!target) {
    return NextResponse.json(
      {
        error: "transfer_not_configured",
        message:
          "Set AGENTPHONE_TRANSFER_TO_NUMBER in .env.local to a teammate's E.164 number for live transfers.",
      },
      { status: 503 },
    );
  }

  let body: TransferBody = {};
  try {
    body = (await request.json()) as TransferBody;
  } catch {
    // Empty body is fine — reason is optional.
  }

  const reason = body.reason?.trim() || "agent escalation";

  try {
    await logCallEvent(
      body.patient_id ?? null,
      body.call_id ?? null,
      "call_transferred",
      "Transferred to care team",
      { target, label, reason },
    );
  } catch (err) {
    // Logging is best-effort; never block the transfer on a log failure.
    console.warn("[voice/transfer-call] logCallEvent failed:", err);
  }

  return NextResponse.json({
    transfer_to: target,
    label,
    reason,
  });
}
