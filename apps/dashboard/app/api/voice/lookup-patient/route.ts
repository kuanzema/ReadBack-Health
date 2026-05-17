import { NextResponse, type NextRequest } from "next/server";

import { findPatientByName } from "@/lib/patient-store";
import { verifyVoiceToolToken } from "@/lib/voice-auth";

interface LookupBody {
  first_name?: string;
  last_name?: string;
  dob?: string;
}

export async function POST(request: NextRequest) {
  const unauthorized = verifyVoiceToolToken(request);
  if (unauthorized) return unauthorized;

  let body: LookupBody;
  try {
    body = (await request.json()) as LookupBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const first = (body.first_name ?? "").trim();
  const last = (body.last_name ?? "").trim();
  if (!first || !last) {
    return NextResponse.json(
      { error: "missing_fields", message: "first_name and last_name are required" },
      { status: 400 },
    );
  }

  try {
    const row = await findPatientByName(first, last);
    if (!row) {
      return NextResponse.json({ match: false });
    }
    return NextResponse.json({
      match: true,
      patient: {
        id: row.id,
        first_name: row.first_name,
        last_name: row.last_name,
        language: row.preferred_language ?? "English",
        date_of_birth: row.date_of_birth,
        intake_source: row.intake_source,
      },
    });
  } catch (err) {
    console.error("[voice/lookup-patient]", err);
    return NextResponse.json(
      { error: "lookup_failed", message: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
