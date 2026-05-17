import { NextResponse, type NextRequest } from "next/server";

import { createCrowdPatient, logCallEvent } from "@/lib/patient-store";
import { verifyVoiceToolToken } from "@/lib/voice-auth";

interface CreateBody {
  first_name?: string;
  last_name?: string;
  dob?: string;
  reason?: string;
  caller_phone?: string;
  language?: string;
  call_id?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
  const dobRaw = (body.dob ?? "").trim();

  if (!first || !last) {
    return NextResponse.json(
      { error: "missing_fields", message: "first_name and last_name are required" },
      { status: 400 },
    );
  }

  // Accept ISO 8601 (YYYY-MM-DD) or fall back to placeholder for the
  // "caller refused DOB" demo edge case.
  const dob = DATE_RE.test(dobRaw) ? dobRaw : "1900-01-01";
  const reasonFinal = reason || "Walk-in (reason not stated)";

  try {
    const row = await createCrowdPatient({
      first_name: first,
      last_name: last,
      date_of_birth: dob,
      reason: reasonFinal,
      caller_phone: body.caller_phone ?? null,
      language: body.language ?? "English",
    });

    await logCallEvent(row.id, body.call_id ?? null, "patient_created", "Crowd intake", {
      first_name: first,
      last_name: last,
      reason: reasonFinal,
      via: "agentphone_inbound",
    });

    return NextResponse.json({
      patient: {
        id: row.id,
        first_name: row.first_name,
        last_name: row.last_name,
        date_of_birth: row.date_of_birth,
        language: row.preferred_language ?? "English",
      },
    });
  } catch (err) {
    console.error("[voice/create-patient]", err);
    return NextResponse.json(
      { error: "create_failed", message: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
