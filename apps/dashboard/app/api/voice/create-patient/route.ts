import { NextResponse, type NextRequest } from "next/server";

import { sendMessage } from "@/lib/agentmail";
import { createCrowdPatient, logCallEvent } from "@/lib/patient-store";
import { verifyVoiceToolToken } from "@/lib/voice-auth";

interface CreateBody {
  first_name?: string;
  last_name?: string;
  email?: string;
  reason?: string;
  caller_phone?: string;
  language?: string;
  call_id?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const unauthorized = verifyVoiceToolToken(request);
  if (unauthorized) return unauthorized;

  let body: CreateBody;
  try {
    body = (await request.json()) as CreateBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const first = (body.first_name ?? "").trim();
  const last = (body.last_name ?? "").trim();
  const reason = (body.reason ?? "").trim();
  const rawEmail = (body.email ?? "").trim().toLowerCase();

  if (!first || !last) {
    return NextResponse.json(
      { error: "missing_fields", message: "first_name and last_name are required" },
      { status: 400 },
    );
  }

  const email = EMAIL_RE.test(rawEmail) ? rawEmail : null;
  const reasonFinal = reason || "Walk-in (reason not stated)";

  try {
    const row = await createCrowdPatient({
      first_name: first,
      last_name: last,
      reason: reasonFinal,
      email,
      caller_phone: body.caller_phone ?? null,
      language: body.language ?? "English",
    });

    await logCallEvent(row.id, body.call_id ?? null, "patient_created", "Crowd intake", {
      first_name: first,
      last_name: last,
      reason: reasonFinal,
      email,
      via: "agentphone_inbound",
    });

    let confirmation: { sent: boolean; messageId?: string; error?: string } = {
      sent: false,
    };
    if (email) {
      try {
        const res = await sendMessage({
          to: [email],
          subject: "Ridgeline Health — we got your call",
          text: [
            `Hi ${first},`,
            "",
            "Thanks for calling Ridgeline Health. We've got your intake on file and our",
            "front desk will text you in the next few minutes with two appointment options",
            "at our Pasadena clinic.",
            "",
            `Reason on file: ${reasonFinal}`,
            "",
            "If anything looks off, just reply to this email and we'll sort it out.",
            "",
            "— Ridgeline Health",
            "1280 Sequoia Ave, Suite 200, Pasadena, CA 91101",
          ].join("\n"),
        });
        confirmation = { sent: true, messageId: res.messageId };
        await logCallEvent(row.id, body.call_id ?? null, "email_sent", "Confirmation email", {
          to: email,
          message_id: res.messageId,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "unknown";
        confirmation = { sent: false, error: message };
        console.error("[voice/create-patient] confirmation email failed", err);
      }
    }

    return NextResponse.json({
      patient: {
        id: row.id,
        first_name: row.first_name,
        last_name: row.last_name,
        email: row.email,
        language: row.preferred_language ?? "English",
      },
      confirmation,
    });
  } catch (err) {
    console.error("[voice/create-patient]", err);
    return NextResponse.json(
      { error: "create_failed", message: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
