import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";
import type { CallTask, Patient } from "@/lib/types";

export interface CrowdPatientRow {
  id: string;
  mrn: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  age: number | null;
  preferred_language: string | null;
  phone: string | null;
  email: string | null;
  intake_source: "seed" | "crowd";
  intake_reason: string | null;
  intake_at: string | null;
  created_at: string | null;
}

/**
 * Convert a sparse Supabase row (crowd intake) into the rich Patient shape the
 * dashboard expects. We fill empty arrays/strings for fields the intake flow
 * doesn't collect — the UI tolerates them.
 */
export function rowToPatient(r: CrowdPatientRow): Patient {
  return {
    id: r.id,
    mrn: r.mrn,
    demographics: {
      firstName: r.first_name,
      lastName: r.last_name,
      dateOfBirth: r.date_of_birth,
      age: r.age ?? 0,
      sex: "",
      gender: "",
      race: "",
      ethnicity: "",
      preferredLanguage: r.preferred_language ?? "English",
      maritalStatus: "",
    },
    contact: {
      phone: r.phone ?? "",
      email: "",
      address: { street: "", city: "", state: "", zip: "" },
    },
    insurance: { provider: "", plan: "", memberId: "" },
    careTeam: { primaryCareProvider: "", specialists: [] },
    allergies: [],
    problemList: [],
    medications: [],
    vitals: {
      recordedDate: "",
      heightCm: 0,
      weightKg: 0,
      bmi: 0,
      bloodPressure: "",
      heartRate: 0,
      respiratoryRate: 0,
      temperatureC: 0,
      oxygenSaturation: 0,
    },
    labResults: [],
    encounters: r.intake_reason
      ? [
          {
            date: r.intake_at ?? new Date().toISOString(),
            type: "Phone intake",
            provider: "Aria (AI intake assistant)",
            chiefComplaint: r.intake_reason,
            summary: `New patient registered via inbound call. Reason: ${r.intake_reason}`,
          },
        ]
      : [],
    immunizations: [],
    carePlan: "",
    chartNote: r.intake_reason
      ? `New patient intake via phone. Stated reason: ${r.intake_reason}.`
      : "New patient — no chart yet.",
    callTranscripts: [],
    intakeSource: r.intake_source,
  };
}

export function rowToCallTask(r: CrowdPatientRow): CallTask {
  return {
    id: `task-${r.id}`,
    patientId: r.id,
    patientName: `${r.first_name} ${r.last_name}`,
    taskType: "New patient intake",
    priority: "normal",
    status: "not_started",
    hint: r.intake_reason ?? "Just intaked — schedule first visit",
    preferredLanguage: r.preferred_language ?? "English",
  };
}

export async function listCrowdPatients(): Promise<CrowdPatientRow[]> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("patients")
    .select(
      "id, mrn, first_name, last_name, date_of_birth, age, preferred_language, phone, email, intake_source, intake_reason, intake_at, created_at",
    )
    .eq("intake_source", "crowd")
    .order("intake_at", { ascending: false });

  if (error) throw new Error(`Supabase listCrowdPatients failed: ${error.message}`);
  return (data ?? []) as CrowdPatientRow[];
}

export async function findPatientByName(
  firstName: string,
  lastName: string,
): Promise<CrowdPatientRow | null> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("patients")
    .select(
      "id, mrn, first_name, last_name, date_of_birth, age, preferred_language, phone, email, intake_source, intake_reason, intake_at, created_at",
    )
    .ilike("first_name", firstName.trim())
    .ilike("last_name", lastName.trim())
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(`Supabase findPatientByName failed: ${error.message}`);
  return (data as CrowdPatientRow | null) ?? null;
}

export interface CreateCrowdPatientInput {
  first_name: string;
  last_name: string;
  /** Optional — defaults to "1900-01-01" placeholder since the column is NOT NULL. */
  date_of_birth?: string | null;
  /** Optional — caller may have refused or garbled the spelling. */
  email?: string | null;
  reason: string;
  caller_phone?: string | null;
  language?: string | null;
}

/**
 * Insert a new patient with a generated `pt-9xxx` id. We pick the next id by
 * scanning existing `pt-9xxx` rows so concurrent intakes don't collide on the
 * same demo run (Postgres uniqueness on `id` would reject, but we want the
 * insert to succeed on first try).
 */
export async function createCrowdPatient(
  input: CreateCrowdPatientInput,
): Promise<CrowdPatientRow> {
  const sb = getServerSupabase();

  // Find next crowd id. Crowd intakes use `pt-9001`+ to stay clear of seed ids (`pt-0001`..`pt-0010`).
  const { data: existing, error: scanErr } = await sb
    .from("patients")
    .select("id")
    .like("id", "pt-9%")
    .order("id", { ascending: false })
    .limit(1);
  if (scanErr) throw new Error(`Supabase id scan failed: ${scanErr.message}`);

  const last = existing?.[0]?.id ?? "pt-9000";
  const lastNum = Number.parseInt(last.replace("pt-", ""), 10);
  const next = `pt-${(lastNum + 1).toString().padStart(4, "0")}`;
  const mrn = `MRN-${Date.now().toString().slice(-6)}`;

  const now = new Date().toISOString();
  const dob = input.date_of_birth && /^\d{4}-\d{2}-\d{2}$/.test(input.date_of_birth)
    ? input.date_of_birth
    : "1900-01-01";
  const age = dob !== "1900-01-01"
    ? Math.max(0, new Date().getFullYear() - Number.parseInt(dob.slice(0, 4), 10))
    : null;
  const email = input.email?.trim().toLowerCase() || null;

  const { data, error } = await sb
    .from("patients")
    .insert({
      id: next,
      mrn,
      first_name: input.first_name.trim(),
      last_name: input.last_name.trim(),
      date_of_birth: dob,
      age,
      preferred_language: input.language ?? "English",
      phone: input.caller_phone ?? null,
      email,
      intake_source: "crowd",
      intake_reason: input.reason,
      intake_at: now,
    })
    .select(
      "id, mrn, first_name, last_name, date_of_birth, age, preferred_language, phone, email, intake_source, intake_reason, intake_at, created_at",
    )
    .single();

  if (error) throw new Error(`Supabase createCrowdPatient failed: ${error.message}`);
  return data as CrowdPatientRow;
}

export interface NextSlotsParams {
  count?: number;
  fromIso?: string;
}

export interface AppointmentSlot {
  id: string;
  starts_at: string;
  ends_at: string;
  provider_name: string | null;
  location_name: string | null;
  appointment_type: string;
}

/**
 * Pull the next N available appointment slots from the appointments table
 * (status='available'). Used by the schedule_appointment agent tool to offer
 * options before booking.
 */
export async function listNextAvailableSlots(
  params: NextSlotsParams = {},
): Promise<AppointmentSlot[]> {
  const sb = getServerSupabase();
  const from = params.fromIso ?? new Date().toISOString();
  const count = params.count ?? 3;

  const { data, error } = await sb
    .from("appointments")
    .select(
      "id, starts_at, ends_at, appointment_type, providers ( first_name, last_name, title ), locations ( name )",
    )
    .eq("status", "available")
    .gte("starts_at", from)
    .order("starts_at", { ascending: true })
    .limit(count);

  if (error) throw new Error(`Supabase listNextAvailableSlots failed: ${error.message}`);

  // The select with foreign-table syntax returns nested objects; flatten them.
  return (data ?? []).map((row: Record<string, unknown>) => {
    const prov = row.providers as { first_name?: string; last_name?: string; title?: string } | null;
    const loc = row.locations as { name?: string } | null;
    return {
      id: row.id as string,
      starts_at: row.starts_at as string,
      ends_at: row.ends_at as string,
      provider_name: prov ? `Dr. ${prov.first_name ?? ""} ${prov.last_name ?? ""}`.trim() : null,
      location_name: loc?.name ?? null,
      appointment_type: (row.appointment_type as string) ?? "follow-up",
    };
  });
}

export async function bookAppointment(
  appointmentId: string,
  patientId: string,
  reason: string,
): Promise<AppointmentSlot> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("appointments")
    .update({
      patient_id: patientId,
      status: "scheduled",
      reason,
      updated_at: new Date().toISOString(),
    })
    .eq("id", appointmentId)
    .eq("status", "available")
    .select(
      "id, starts_at, ends_at, appointment_type, providers ( first_name, last_name, title ), locations ( name )",
    )
    .single();

  if (error) throw new Error(`Supabase bookAppointment failed: ${error.message}`);
  if (!data) throw new Error("Slot no longer available");

  const prov = data.providers as { first_name?: string; last_name?: string; title?: string } | null;
  const loc = data.locations as { name?: string } | null;
  return {
    id: data.id as string,
    starts_at: data.starts_at as string,
    ends_at: data.ends_at as string,
    provider_name: prov ? `Dr. ${prov.first_name ?? ""} ${prov.last_name ?? ""}`.trim() : null,
    location_name: loc?.name ?? null,
    appointment_type: (data.appointment_type as string) ?? "follow-up",
  };
}

/**
 * Delete a crowd-intake patient and release any appointments they had booked
 * back to 'available'. Refuses to delete seed patients (the 10 demo rows).
 *
 * Returns the deleted patient row so the caller can log/display it.
 */
export async function deleteCrowdPatient(patientId: string): Promise<{ id: string; first_name: string; last_name: string } | null> {
  const sb = getServerSupabase();

  // Guard: only crowd patients are deletable. Look up first to reject seeds with a clear error.
  const { data: existing, error: lookupErr } = await sb
    .from("patients")
    .select("id, first_name, last_name, intake_source")
    .eq("id", patientId)
    .maybeSingle();
  if (lookupErr) throw new Error(`deleteCrowdPatient lookup failed: ${lookupErr.message}`);
  if (!existing) return null;
  if (existing.intake_source !== "crowd") {
    throw new Error(`Refusing to delete seed patient ${patientId}`);
  }

  // Release any appointments back to 'available'.
  const { error: releaseErr } = await sb
    .from("appointments")
    .update({ patient_id: null, status: "available", reason: null })
    .eq("patient_id", patientId);
  if (releaseErr) {
    console.warn(`[deleteCrowdPatient] appointment release warning for ${patientId}:`, releaseErr.message);
  }

  const { error: delErr } = await sb.from("patients").delete().eq("id", patientId);
  if (delErr) throw new Error(`deleteCrowdPatient delete failed: ${delErr.message}`);

  return {
    id: existing.id as string,
    first_name: existing.first_name as string,
    last_name: existing.last_name as string,
  };
}

export async function logCallEvent(
  patientId: string | null,
  callSessionId: string | null,
  actionType: string,
  actionLabel: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const sb = getServerSupabase();
  await sb.from("action_logs").insert({
    patient_id: patientId,
    call_session_id: callSessionId,
    action_type: actionType,
    action_label: actionLabel,
    action_payload: payload,
    status: "success",
  });
}
