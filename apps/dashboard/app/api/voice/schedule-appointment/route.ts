import { NextResponse, type NextRequest } from "next/server";

import {
  bookAppointment,
  listNextAvailableSlots,
  logCallEvent,
} from "@/lib/patient-store";
import { verifyVoiceToolToken } from "@/lib/voice-auth";

interface ScheduleBody {
  patient_id?: string;
  slot_id?: string;
  reason?: string;
  call_id?: string;
  /** When true, just return the next available slots without booking. */
  list_only?: boolean;
}

export async function POST(request: NextRequest) {
  const unauthorized = verifyVoiceToolToken(request);
  if (unauthorized) return unauthorized;

  let body: ScheduleBody;
  try {
    body = (await request.json()) as ScheduleBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  try {
    // List-only mode: agent asks for options before committing.
    if (body.list_only || !body.slot_id) {
      const slots = await listNextAvailableSlots({ count: 3 });
      return NextResponse.json({
        slots: slots.map((s) => ({
          slot_id: s.id,
          starts_at: s.starts_at,
          ends_at: s.ends_at,
          provider: s.provider_name,
          location: s.location_name,
          appointment_type: s.appointment_type,
        })),
      });
    }

    if (!body.patient_id) {
      return NextResponse.json(
        { error: "missing_fields", message: "patient_id required to book" },
        { status: 400 },
      );
    }

    const reason = (body.reason ?? "Patient call").trim() || "Patient call";
    const booked = await bookAppointment(body.slot_id, body.patient_id, reason);

    await logCallEvent(body.patient_id, body.call_id ?? null, "appointment_booked", "Appointment booked", {
      slot_id: body.slot_id,
      starts_at: booked.starts_at,
      provider: booked.provider_name,
      location: booked.location_name,
      reason,
    });

    return NextResponse.json({
      appointment: {
        id: booked.id,
        starts_at: booked.starts_at,
        ends_at: booked.ends_at,
        provider: booked.provider_name,
        location: booked.location_name,
      },
    });
  } catch (err) {
    console.error("[voice/schedule-appointment]", err);
    return NextResponse.json(
      { error: "schedule_failed", message: err instanceof Error ? err.message : "unknown" },
      { status: 500 },
    );
  }
}
