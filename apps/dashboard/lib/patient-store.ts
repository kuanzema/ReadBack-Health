import "server-only";

import { getServerSupabase } from "@/lib/supabase/server";
import type {
  Allergy,
  CallTask,
  CallTranscript,
  Condition,
  Encounter,
  Immunization,
  LabResult,
  Medication,
  Patient,
  Vitals,
} from "@/lib/types";

interface ProviderRef {
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  specialty: string | null;
}

interface LocationRef {
  name: string | null;
}

/**
 * Full Supabase `patients` row. Nested jsonb columns are stored in the shape
 * the Patient type already expects, so we mostly pass them straight through.
 * The `providers` / `locations` joins are pulled via foreign-table select
 * (see {@link PATIENT_SELECT}) so the PCP string can be rebuilt.
 */
export interface PatientRow {
  id: string;
  mrn: string;
  first_name: string;
  last_name: string;
  date_of_birth: string;
  age: number | null;
  sex: string | null;
  gender: string | null;
  race: string | null;
  ethnicity: string | null;
  preferred_language: string | null;
  preferred_contact_method: string | null;
  marital_status: string | null;
  phone: string | null;
  email: string | null;
  address_street: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  insurance_provider: string | null;
  insurance_plan: string | null;
  insurance_member_id: string | null;
  primary_provider_id: string | null;
  preferred_location_id: string | null;
  problem_list: Condition[] | null;
  medications: Medication[] | null;
  allergies: Allergy[] | null;
  vitals: Vitals | null;
  chart_note: string | null;
  care_plan: string | null;
  immunizations: Immunization[] | null;
  lab_results: LabResult[] | null;
  encounters: Encounter[] | null;
  call_transcripts: CallTranscript[] | null;
  created_at: string | null;
  updated_at: string | null;
  intake_source: "seed" | "crowd";
  intake_reason: string | null;
  intake_at: string | null;
  providers?: ProviderRef | null;
  locations?: LocationRef | null;
}

/**
 * Narrow legacy alias. Callers that only care about the sparse intake columns
 * (lookup-patient route, create-patient route) keep working without churn.
 */
export type CrowdPatientRow = Pick<
  PatientRow,
  | "id"
  | "mrn"
  | "first_name"
  | "last_name"
  | "date_of_birth"
  | "age"
  | "preferred_language"
  | "phone"
  | "intake_source"
  | "intake_reason"
  | "intake_at"
  | "created_at"
>;

const PATIENT_SELECT = `
  id, mrn, first_name, last_name, date_of_birth, age, sex, gender, race, ethnicity,
  preferred_language, preferred_contact_method, marital_status, phone, email,
  address_street, address_city, address_state, address_zip,
  insurance_provider, insurance_plan, insurance_member_id,
  primary_provider_id, preferred_location_id,
  problem_list, medications, allergies, vitals, chart_note, care_plan,
  immunizations, lab_results, encounters, call_transcripts,
  created_at, updated_at, intake_source, intake_reason, intake_at,
  providers:primary_provider_id ( first_name, last_name, title, specialty ),
  locations:preferred_location_id ( name )
`;

const CROWD_SELECT =
  "id, mrn, first_name, last_name, date_of_birth, age, preferred_language, phone, intake_source, intake_reason, intake_at, created_at";

const EMPTY_VITALS: Vitals = {
  recordedDate: "",
  heightCm: 0,
  weightKg: 0,
  bmi: 0,
  bloodPressure: "",
  heartRate: 0,
  respiratoryRate: 0,
  temperatureC: 0,
  oxygenSaturation: 0,
};

function formatProvider(p: ProviderRef | null | undefined): string {
  if (!p) return "";
  const name = `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim();
  if (!name) return "";
  const title = p.title ? `, ${p.title}` : "";
  const specialty = p.specialty ? ` (${p.specialty})` : "";
  return `Dr. ${name}${title}${specialty}`;
}

/**
 * Convert a Supabase patient row into the rich Patient shape the dashboard
 * expects. Works for both seed rows (full chart) and crowd intakes (sparse,
 * jsonb columns null) — nulls fall back to empty arrays/strings so the UI
 * renders cleanly either way.
 */
export function rowToPatient(r: PatientRow): Patient {
  const isCrowd = r.intake_source === "crowd";

  const fallbackCrowdEncounter: Encounter[] =
    isCrowd && r.intake_reason
      ? [
          {
            date: r.intake_at ?? new Date().toISOString(),
            type: "Phone intake",
            provider: "Aria (AI intake assistant)",
            chiefComplaint: r.intake_reason,
            summary: `New patient registered via inbound call. Reason: ${r.intake_reason}`,
          },
        ]
      : [];

  const fallbackCrowdNote = r.intake_reason
    ? `New patient intake via phone. Stated reason: ${r.intake_reason}.`
    : "New patient — no chart yet.";

  return {
    id: r.id,
    mrn: r.mrn,
    demographics: {
      firstName: r.first_name,
      lastName: r.last_name,
      dateOfBirth: r.date_of_birth,
      age: r.age ?? 0,
      sex: r.sex ?? "",
      gender: r.gender ?? "",
      race: r.race ?? "",
      ethnicity: r.ethnicity ?? "",
      preferredLanguage: r.preferred_language ?? "English",
      maritalStatus: r.marital_status ?? "",
    },
    contact: {
      phone: r.phone ?? "",
      email: r.email ?? "",
      address: {
        street: r.address_street ?? "",
        city: r.address_city ?? "",
        state: r.address_state ?? "",
        zip: r.address_zip ?? "",
      },
    },
    insurance: {
      provider: r.insurance_provider ?? "",
      plan: r.insurance_plan ?? "",
      memberId: r.insurance_member_id ?? "",
    },
    careTeam: {
      primaryCareProvider: formatProvider(r.providers),
      specialists: [],
    },
    allergies: r.allergies ?? [],
    problemList: r.problem_list ?? [],
    medications: r.medications ?? [],
    vitals: r.vitals ?? EMPTY_VITALS,
    labResults: r.lab_results ?? [],
    encounters: r.encounters ?? fallbackCrowdEncounter,
    immunizations: r.immunizations ?? [],
    carePlan: r.care_plan ?? "",
    chartNote: r.chart_note ?? (isCrowd ? fallbackCrowdNote : ""),
    callTranscripts: r.call_transcripts ?? [],
    intakeSource: r.intake_source,
  };
}

export function rowToCallTask(r: PatientRow | CrowdPatientRow): CallTask {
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

/**
 * Pull every patient — seed and crowd — from Supabase. Crowd intakes are
 * sorted to the top (most-recent intake first); seeds follow by id. The
 * dashboard merges them into one list, so order here drives queue order.
 */
export async function listAllPatients(): Promise<PatientRow[]> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("patients")
    .select(PATIENT_SELECT)
    .order("intake_source", { ascending: true }) // 'crowd' < 'seed' alphabetically
    .order("intake_at", { ascending: false, nullsFirst: false })
    .order("id", { ascending: true });

  if (error) throw new Error(`Supabase listAllPatients failed: ${error.message}`);
  return (data ?? []) as unknown as PatientRow[];
}

export async function getPatientById(id: string): Promise<PatientRow | null> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("patients")
    .select(PATIENT_SELECT)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`Supabase getPatientById failed: ${error.message}`);
  return (data as unknown as PatientRow | null) ?? null;
}

export async function findPatientByName(
  firstName: string,
  lastName: string,
): Promise<CrowdPatientRow | null> {
  const sb = getServerSupabase();
  const { data, error } = await sb
    .from("patients")
    .select(CROWD_SELECT)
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
  date_of_birth: string;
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
  const dob = input.date_of_birth;
  const age = dob && /^\d{4}-\d{2}-\d{2}$/.test(dob)
    ? Math.max(0, new Date().getFullYear() - Number.parseInt(dob.slice(0, 4), 10))
    : null;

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
      intake_source: "crowd",
      intake_reason: input.reason,
      intake_at: now,
    })
    .select(CROWD_SELECT)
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
